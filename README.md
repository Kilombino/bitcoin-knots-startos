<p align="center">
  <img src="icon.svg" alt="Bitcoin Knots Logo" width="21%">
</p>

# Bitcoin Knots on StartOS

> Everything not listed in this document should behave the same as upstream
> Bitcoin Knots. If a feature, setting, or behavior is not mentioned here, the
> upstream documentation is accurate and fully applicable — see the
> Documentation section of `instructions.md` for links.

[Bitcoin Knots](https://github.com/bitcoinknots/bitcoin) is a derivative of Bitcoin Core with a larger set of policy controls and a built-in wallet surface. This package runs the official Bitcoin Knots release and follows the chain that release enforces, including the proof-of-work change at block 961,640, so it does not share blocks with Bitcoin Core past that height. Like the other bitcoind flavors it runs with an embedded I2P router beside it and an RPC proxy in front of it that, when the node is pruned, fetches missing blocks from the p2p network.

- **Upstream repo:** <https://github.com/bitcoinknots/bitcoin>
- **Wrapper repo:** <https://github.com/Kilombino/bitcoin-knots-startos>

**Why the package id is `bitcoind` and the flavor `#knots`.** Every Bitcoin Knots package StartOS users have run under the name "Bitcoin Knots" used id `bitcoind` with flavor `#knots`: Start9's original Knots package, the community-registry package maintained at [Horizon-btc/knots-startos](https://github.com/Horizon-btc/knots-startos) until it was delisted, and the re-signed builds of it served at registry.kilombino.com. StartOS matches updates by id and flavor, so keeping both is what lets those installs update in place, keeping their chain, wallets and settings, and what keeps dependents that ask for `bitcoind` at `#knots` working. This package's revisions start above the last one those releases used, leaving a gap so a late release from the old line cannot share a version with different contents. The code descends from Start9's Knots package (now [Start9-Community/bitcoin-knots-prerdts-startos](https://github.com/Start9-Community/bitcoin-knots-prerdts-startos), whose history this repository keeps), which carries Start9's current bitcoind packaging; the Horizon package diverged from it in May 2026 and stayed on an older start-sdk.

---

## Table of Contents

- [Image and Container Runtime](#image-and-container-runtime)
- [Volume and Data Layout](#volume-and-data-layout)
- [File Models](#file-models)
- [Dependencies](#dependencies)
- [Network Access and Interfaces](#network-access-and-interfaces)
- [Installation and First-Run Flow](#installation-and-first-run-flow)
- [Actions](#actions)
- [Tasks](#tasks)
- [Health Checks](#health-checks)
- [Backups and Restore](#backups-and-restore)
- [Limitations and Differences](#limitations-and-differences)
- [Quick Reference for AI Consumers](#quick-reference-for-ai-consumers)

---

## Image and Container Runtime

The node binary does not come from a registry. The repo's own `Dockerfile` downloads the upstream release tarball from `bitcoinknots.org`, verifies it, and copies `bitcoind` and `bitcoin-cli` onto a slim Debian base. Three registry images run alongside it.

| Property      | Value                                                                       |
| ------------- | --------------------------------------------------------------------------- |
| Image         | Built from `Dockerfile` — upstream release binaries on `debian:stable-slim` |
| Architectures | x86_64, aarch64, riscv64                                                    |
| Entrypoint    | `bitcoind`                                                                  |

Verification is a signer quorum rather than a single trusted key: `SHA256SUMS.asc` must carry good signatures from a quorum of **distinct** signers holding keys committed under `assets/release-keys/`, counted by primary fingerprint so that one signer's subkeys cannot vote twice, and the keyring is asserted equal to the pinned set so a stray key cannot join the count. Only then is the tarball checked against `SHA256SUMS`. The pinned signers are seven Guix builders whose keys are published in [bitcoinknots/guix.sigs](https://github.com/bitcoinknots/guix.sigs/tree/knots/builder-keys) (luke-jr, mhr6091, chrisguida, bitmoda, bitcoinmechanic, kwsantiago, leo-haf), and three of them must have signed; five did for the pinned release. The runtime image adds `curl` and `aria2` (the snapshot download shells out to them, over https and BitTorrent), `jq`, `yq`, and `e2fsprogs`.

| Subcontainer   | Image                   | Lifetime             | Purpose                                                                                                                                                                                                                                    |
| -------------- | ----------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `bitcoind-sub` | built locally           | the running service  | The `bitcoind` daemon — this is the one to `attach` to                                                                                                                                                                                     |
| `i2pd-sub`     | `purplei2p/i2pd`        | while I2P is enabled | Embedded I2P router: SAM bridge, SOCKS proxy, I2PControl                                                                                                                                                                                   |
| `proxy-sub`    | `btc-rpc-proxy`         | always               | Serves JSON-RPC on 8332; fetches pruned blocks over p2p                                                                                                                                                                                    |
| _temporaries_  | built locally, `python` | seconds to hours     | One per action that shells out — `assumeutxo`, `delete-peers`, `delete-txindex`, `delete-coinstats`, `getnetworkinfo`, `getblockchaininfo`, every Wallet-group action, and `rpc-auth-generator` (the `python` image, running `rpcauth.py`) |

Three oneshots bracket the daemons. `nocow` sets the btrfs no-COW attribute across the data directory and must finish before `bitcoind` starts. `synced-true` runs after it, and is described under [Installation and First-Run Flow](#installation-and-first-run-flow). `publish-rpc` also runs each time `bitcoind` becomes ready, copying the cookie and the `prune` setting to the `public` volume for dependents.

The i2pd image has no riscv64 build and is declared `emulateMissing: true`, so on riscv64 hardware the I2P router runs emulated.

## Volume and Data Layout

Three volumes. Everything the node writes lives in one; the embedded I2P router keeps its own; dependents read the third.

| Volume   | Mount Point      | Purpose                                                                                                                                       |
| -------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `main`   | `/root/.bitcoin` | The bitcoind data directory — `bitcoin.conf`, `blocks/`, `chainstate/`, `indexes/`, wallets, `peers.dat`, the RPC `.cookie`, and `store.json` |
| `i2pd`   | `/home/i2pd`     | i2pd's data directory — `data/i2pd.conf`, the router identity, and its netDb                                                                  |
| `public` | —                | Copies of the RPC cookie (`.cookie`) and the `prune` setting for dependents. Not mounted by bitcoind; not backed up                           |

**Dependents mount the `public` volume (`rpcVolumeId`), never `main`**, which holds the wallets. `publish-rpc` writes `.cookie` (`rpcCookieName`, mode 0600) and `prune` (`rpcPruneName`, bitcoind's `prune` setting, `0` when unpruned) each time `bitcoind` becomes ready, each through a temp file and a rename; the published cookie is removed at the start of every run, so its absence means Bitcoin is down. Mount the volume, never a file in it: a file mount keeps the copy of the start it was made on.

`store.json` sits inside the bitcoind data directory rather than on a volume of its own; it holds StartOS-side state, not upstream configuration. The Download UTXO Snapshot action additionally mounts the `main` volume's `tmp` subdirectory at `/tmp` inside its own subcontainer and downloads into `tmp/snap/`, so a part-downloaded snapshot occupies the data volume rather than container storage. While a loaded snapshot is being validated, bitcoind keeps two chainstates: `chainstate_snapshot/` (the one in use) and `chainstate/` (the background one), and folds them into `chainstate/` when validation reaches the snapshot height.

## File Models

Three models, and ownership is decided per key rather than per file: some keys are enforced on every write, some are seeded once and then yours, and one is derived from the addresses StartOS has published.

| File                          | Format | Modelled                  | Written by                                                                                                      |
| ----------------------------- | ------ | ------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `/root/.bitcoin/bitcoin.conf` | INI    | Yes — `FileHelper.string` | Install, every init, the four config actions, the RPC-user actions, `watchHosts`, and the `synced-true` oneshot |
| `/root/.bitcoin/store.json`   | JSON   | Yes — `FileHelper.json`   | Install, every init, `main`, and several actions                                                                |
| `/home/i2pd/data/i2pd.conf`   | INI    | Yes — `FileHelper.ini`    | Init, plus one version migration (the one-time bandwidth raise)                                                 |

**A key the package does not model is left alone.** Both INI models parse loosely, so a setting you add by hand that the schema does not declare rides through every rewrite untouched. Everything below concerns the keys the package _does_ declare.

### bitcoin.conf

**Enforced** — rewritten to a fixed value whenever the package writes the file, all constants: `rpcbind`, `rpcallowip`, `rpccookiefile`, `rest`, `listen`, `discover`, `whitebind`, and `deprecatedrpc`. `rest` stays on for dependents on the `rpc-local` binding (see [Network Access and Interfaces](#network-access-and-interfaces)). `discover=0` keeps bitcoind from announcing the IP its peers see it at, which it would pair with the container port 58333 rather than the host's 8333; the node advertises a clearnet address only through `externalip`, which carries the published port. `rpcuser` and `rpcpassword` are modelled as "must be absent", so a value on disk is discarded on the next write rather than honoured. Unlike Bitcoin Core, `mempoolfullrbf` **is** configurable here.

**Knots exposes far more policy than Core does**, and this package models all of it: parasite and token rejection, dead-branch and BPUB data counting, bare pubkey, anchor and datacarrier permissions, script and legacy-sigop limits, datacarrier cost, ancestor and descendant limits, dust relay fee, ephemeral and unknown-witness handling, mempool replacement and TRUC policy, coin-age and maturity relay floors, and block template sizing. Each is a plain configurable key with Knots' own default when unset.

`consensusrules` is not modelled. The release enforces its consensus rules on mainnet by itself, so no setting is needed; a `consensusrules` line written by an earlier package rides through untouched, and the release accepts it. `datacarriersize` is capped at 83 in the form because that is the release's own maximum: a larger value written by hand is lowered to 83 by bitcoind, which logs `Limiting datacarriersize to 83`.

**Seeded at install and then yours.** Install overrides these and nothing else:

| Key                                                                                  | Upstream default             | Seeded value                                     | Why                                    |
| ------------------------------------------------------------------------------------ | ---------------------------- | ------------------------------------------------ | -------------------------------------- |
| `zmqpubrawblock`, `zmqpubhashblock`, `zmqpubrawtx`, `zmqpubhashtx`, `zmqpubsequence` | off                          | ports 28332 (block) and 28333 (transaction)      | Dependent services subscribe to them   |
| `blockfilterindex`                                                                   | off                          | `basic`                                          | Dependents need BIP158 filters         |
| `dbcache`                                                                            | 450 MiB                      | 25% of system RAM, capped at 5120 MiB            | Faster initial sync                    |
| `dbbatchsize`                                                                        | 16 MiB                       | Scaled to system RAM, between 16 and 32 MiB      | Faster initial sync                    |
| `prune`                                                                              | 0 (archival)                 | The 550 MiB floor, on disks below roughly 900 GB | Fit the chain to the disk              |
| `i2psam`                                                                             | off                          | The embedded I2P router's SAM address            | I2P peering without a separate service |
| `assumevalid`                                                                        | A hash built into the binary | A hash pinned by this package                    | —                                      |

These are starting points, not assertions: nothing re-imposes them, so changing one in the config forms sticks. The two sync-boost values are the exception, and they are removed rather than re-asserted — see below.

**Derived**: `externalip` is written by `watchHosts` from the addresses actually published on the peer interface — onion addresses contributed by the Tor plugin, plus public IPv4 — and re-asserted whenever that list changes. Editing it by hand does not stick.

**Cleared automatically**: `dbcache` and `dbbatchsize` are an initial-sync boost. The `synced-true` oneshot deletes both keys from the file when sync completes, freeing the RAM. Set them again afterwards if you want the larger values permanently.

Two timing details decide when a hand edit is corrected. The enforced keys are repaired whenever the package writes the file **at all** — every init (install, update, restore) and every config action — but not on a plain restart, so an edit can survive until one of those happens. And because `main` watches the whole parsed file, any write that actually changes a value restarts the service; a form submitted unchanged is not written and does not restart.

Three values are coerced rather than enforced: a `prune` target between 1 and the 550 MiB floor is raised to the floor, a `maxconnections` below 40 is raised to 40, and `i2p` is dropped from `onlynet` while `i2psam` is absent, because bitcoind refuses to start restricted to a network it has no proxy for. That drop never empties `onlynet`: an empty list is no restriction at all, so where `i2p` is the only entry the `i2psam` address is restored instead, and a node confined to I2P is never handed clearnet. For the same reason `onlynet` is the one field whose invalid values are not repaired — an entry the package does not offer, `cjdns` or a typo, is written back untouched, and bitcoind refusing to start on it beats the package quietly deleting the restriction.

**Values are written verbatim.** bitcoind takes everything after the first `=` as the value, quotes and backslashes included, up to the end of the line or a `#`. The package quotes and escapes nothing, so a Block Notify command reaches the shell exactly as entered. Text settings and peer lists refuse `#` and line breaks.

Migration decodes legacy INI-written values in place; it does not regroup repeated directives. A switch to a Bitcoin Core release that still writes INI is refused if its writer would alter an on-disk value, such as a Block Notify command with `=` or `;`.

**An empty Connect list disables automatic outbound connections.** The file model reads `connect=` and `connect=0` as empty and saves the restriction as `noconnect=1`. Older revisions keep the flag on downgrade even though they do not show it in Peer Settings. An empty Add Node list does not restrict automatic connections. Saving an existing Connect configuration preserves hand-written `addnode=` entries.

In the default section, a negating `noconnect` discards earlier `connect` targets, not later ones. Knots treats `noconnect=0` as a target, not a negation. The file model preserves that hidden target while the visible Connect list is unchanged.

Modeled booleans and `blockfilterindex` in this file’s default section use Knots’ first effective value after the last negation. An unrelated save keeps a final negation so a later `includeconf` value can still apply. Pruning writes an explicit `txindex=0` instead.

An unrelated save preserves the block filter index’s all-types or named-filter mode. It leaves `blockfilterindex` and `disablewallet` unset when absent from the main file, so an included assignment can still apply.

### i2pd.conf

Written at init, which is what makes most of it yours. `merge` fills in missing keys from their defaults and repairs invalid ones; a valid value you set survives — `bandwidth` accepts `L`, `O`, `P`, `X`, or a number in KB/s. The one exception, once: the release that raised the shipped bandwidth default from `L` to `O` also raises an existing `bandwidth = L` in a single migration write, because the package cannot tell its own old default from a hand-set `L`. That release's notes disclose it; any value set afterwards, `L` included, sticks.

The exceptions are literals, repaired at the next init: `log=stdout` and `loglevel=warn` (pinned at `critical` in earlier revisions, which is how a failing SAM bridge left no trace at all), and the loopback addresses for the SOCKS proxy and I2PControl, neither of which may be exposed beyond the service's own network namespace. Everything else — bandwidth class, transit share and tunnel limits, the listen port, the web console — is a default only, and is the supported way to tune i2pd, since none of it is in the StartOS UI. Two of those defaults are policy rather than tuning: `bandwidth=O` and `notransit=true`. i2pd's bandwidth, share and transit-tunnel limits all cap **transit** — traffic relayed for other I2P users — and none of them touches the node's own, so refusing transit is what takes relayed traffic to zero while `O` keeps the advertised capacity that makes this router's own LeaseSet publication land. Setting `notransit=false` turns relaying back on, bounded by `bandwidth` and `share`. Enabling `http.enabled` is what publishes the I2P console interface.

### store.json

StartOS-side state, none of it upstream configuration. `reindexBlockchain` and `reindexChainstate` are one-shot flags: the next start converts each into a bitcoind argument and clears it. `fullySynced` gates the Sync Complete notification, and `snapshotInUse` records that a UTXO snapshot is loaded. `selectedWallet` records which wallet the Wallet-group actions operate on. `reattachPeerOnions` keeps the legacy peer-address migration pending until a compatible Tor and an enabled peer binding are available. `walletRpcAvailable` records whether the running node answers wallet RPCs. Each start clears it. The package polls `listwallets` alongside Index Sync, regardless of the index RPC's result. A successful call confirms availability even if no wallets are loaded; method not found means the wallet is disabled.

The store is shared across bitcoind flavors along with the rest of the volume, which is why every flavor declares all of these keys — including ones it never acts on.

## Dependencies

One, optional and conditional on how the node is configured.

| Dependency | Kind      | Health checks | Mounts | Why                                                                  |
| ---------- | --------- | ------------- | ------ | -------------------------------------------------------------------- |
| Tor        | `running` | none          | none   | Outbound peer connections over Tor, and advertising an onion address |

It becomes a running dependency only when the node is actually set up for onion connectivity — an `externalip` containing a `.onion`, or an `onlynet` that includes `onion`. The optional dependency is declared once in `startos/dependencies.ts`; its `enabled` watcher activates that running requirement only in those cases.

Tor's SOCKS address is resolved over the service bridge with a fallback port, so `-onion` is passed on **every** start whether or not Tor is installed. A missing Tor is a connection refused, not an error, and the fallback keeps the address stable across Tor being installed, updated, or removed, so those events do not restart Bitcoin.

## Network Access and Interfaces

Two interfaces always, and a third when the I2P web console is on. Three more hosts bind ports with no interface attached: `rpc-local`, `peer-local`, and, when ZeroMQ is enabled, `zmq`.

| Interface          | Id            | Type | Port                   | Present                                                                                |
| ------------------ | ------------- | ---- | ---------------------- | -------------------------------------------------------------------------------------- |
| RPC                | `rpc`         | api  | 8332                   | always                                                                                 |
| Peer               | `peer`        | p2p  | 8333 (container 58333) | always                                                                                 |
| I2P Daemon Console | `i2p-console` | ui   | 7070                   | only if the i2pd web console is turned on in i2pd.conf by hand (off; no action for it) |

**Legacy peer onions:** every init retires the old container-port 8333 binding on `peer` if it is still there, then asks Tor, through `tor-startos`'s `setupOnionReattachment`, to attach that host's retained addresses to container port 58333. It is an init step rather than a migration because an install whose data version is a range, which a flavor switch leaves behind, never runs a migration's `up()`. Their public onion port remains 8333. The request waits for Tor `0.4.9.13:1` or later and for the peer binding to be enabled. It never automatically moves an address from another host.

**`zmq` is bridge-only.** When ZeroMQ is enabled, bitcoind publishes `rawblock` and `hashblock` on container port 28332 and `rawtx`, `hashtx`, and `sequence` on 28333. ZeroMQ has no authentication, and those topics include the node's own transactions as it broadcasts them, so the `zmq` host binds both ports with no exported interface, which keeps them on loopback and the LXC bridge — never the LAN, never the internet. A dependent resolves each port on its own with `sdk.host.getBridgeAddress({ hostId: zmqHostId, internalPort: zmqPortBlock })` (or `zmqPortTransaction`); no `ssl` option, as for `peer-local`. An app running off the server cannot subscribe.

**Port 8332 belongs to `btc-rpc-proxy`, not bitcoind.** bitcoind binds `0.0.0.0:58332` with REST enabled; the proxy takes 8332, forwards JSON-RPC to it, and answers everything else — REST included — 404. On a pruned node it additionally fetches blocks the node has pruned from the p2p network on demand and verifies them against their hash, merkle root, and witness commitment, and that no transaction repeats, before answering. The interface, port, and credentials are identical pruned or not.

**`rpc-local` is bitcoind's own port, bridge-only.** The REST interface is unauthenticated and cannot be enabled per binding, so it must never sit on the exported `rpc` host, which the user may publish on the LAN, Tor, or a clearnet domain. The `rpc-local` host publishes 58332 with no exported interface, which keeps it on loopback and the LXC bridge, and a dependent that reads over REST (electrs) resolves it with `sdk.host.getBridgeAddress({ hostId: rpcLocalHostId, internalPort: rpcPortLocal })` — no `ssl` option, as for `peer-local` — and authenticates JSON-RPC there with the cookie from the `public` volume. It bypasses the proxy, so a pruned node's missing blocks are not fetched there. Host id, port, volume and file name are the same as Bitcoin Core's package, so dependents built against Core's `utils` find them unchanged.

**`peer-local` is a binding, not an interface, and dependents have to know the difference.** bitcoind plain-`bind`s container port 58333, on IPv4 and IPv6, and `whitebind`s 58334. The `peer` interface maps onto the first; the `peer-local` host publishes the second with no exported interface, which keeps it on loopback and the LXC bridge — never the LAN, never the internet. A dependent that pulls historical blocks over p2p (electrs, NBXplorer) resolves it with `sdk.host.getBridgeAddress({ hostId: peerLocalHostId, internalPort: peerPortLocal })` and connects with `noban`, `download`, and `mempool` permissions, exempt from inbound eviction and from the upload-target cutoff. Both exemptions presuppose an inbound slot to take. bitcoind reserves 11 connections for its own outbound peers, so below 12 there is no inbound capacity at all; and because Core protects up to 28 candidates before it will evict any of them, a full node cannot evict one to seat a whitelisted arrival either until it holds roughly 29 inbound peers — under that the connection is dropped at accept whatever its permissions. The config field floors at 40, the smallest value that leaves those 29 slots. Pointed at `peer` instead, it lands on the plain bind with no permissions, in the same pool as anonymous inbound peers.

## Installation and First-Run Flow

There is no setup wizard, no credential to enter, and no task raised at install — the node begins its Initial Block Download as soon as it is started. What install does do is size two settings to the hardware it landed on.

1. **Disk-aware sizing.** On a disk below roughly 900 GB, `prune` is seeded to the 550 MiB floor and the Transaction Index field is disabled in the form; above it, the node is archival. Pruning also forces `txindex` off whenever it is on.
2. **Seeded divergences.** The ZeroMQ publishers and `blockfilterindex` are switched on because dependent services need them, `i2psam` points at the embedded router, `dbcache` and `dbbatchsize` are scaled to system RAM for the duration of the sync, and `assumevalid` is pinned.
3. **Every init repairs all three models.** Install, update, and restore each merge `store.json`, `i2pd.conf`, and `bitcoin.conf`, which fills in missing keys and corrects invalid ones. An update is therefore how a new enforced value reaches an existing install.
4. **`externalip` is derived, not asked for.** It follows whatever addresses are published on the peer interface, so adding a Tor address there is what makes the node advertise it and what turns Tor into a running dependency.
5. **Every start** runs `nocow` and `clean-chainstate-old` before bitcoind.
6. **When sync completes**, `synced-true` posts a Sync Complete notification and clears the two cache settings. It fires once per data directory; a reindex resets the flag, so it fires again when that finishes.

**Updating from an earlier `#knots` release** (Horizon's community package or the registry.kilombino.com builds, all on an older start-sdk) is an ordinary update that keeps the data directory, and so is a switch from the retired `#knotsrdts` flavor. The one migration, `up` of this package's first revision, does two things. It decodes values the old `FileHelper.ini` writer had quoted or escaped in `bitcoin.conf`, without regrouping lines. And because those releases reached I2P through the separate I2Pd service, passing its SAM address on the command line rather than in `bitcoin.conf`, it sets `i2psam` to the embedded router whenever the old package would have used I2P (no `onlynet` line, or one that includes `i2p`), so I2P peering and `onlynet=i2p` survive the update. The new `i2pd` and `public` volumes are created empty. Every init then retires the old container-port 8333 peer binding and re-attaches its onion addresses to 58333 (see [Network Access and Interfaces](#network-access-and-interfaces)). Every init also rewrites the enforced `bitcoin.conf` keys, so an update from any earlier release moves bitcoind's RPC to container port 58332 behind the proxy and turns REST on, pruned or not, with no migration of its own. The update cannot be reversed: there is no `down` migration.

**There is no switch to or from Bitcoin Core or the other bitcoind flavors.** They do not follow the proof-of-work change at block 961,640, so a data directory past that block from one of them is not a chain this release can continue, and the reverse holds too. Uninstall one (which deletes its blockchain data) and install the other.

## Actions

Twenty-five actions, twenty-three of them user-facing. The OS already carries each one's name, description, warning, visibility, permitted statuses, and input schema; what follows is what it cannot. One thing applies to all of them that write `bitcoin.conf`: `main` watches the whole file, so a write that changes any value restarts the node, while a form submitted unchanged is not written and does not restart.

### Mempool, Peer, RPC, and Other Settings

The four configuration actions. Each writes only the fields it presents, and each costs seconds plus a restart. All are safe to re-run; the form is pre-filled from the current file, so re-running without editing is a no-op.

- **Other Settings** carries the two consequential ones. Turning pruning **off** sets the reindex flag, so the next start rebuilds the databases from the blocks already on disk. Turning it **on** forces `txindex` off and has the proxy fetch pruned blocks.
- **Peer Settings** is where the embedded I2P router is switched on and off; turning the SAM proxy off here stops the router, swaps the I2P health check for a disabled placeholder, and drops `i2p` from Onlynet if it was selected. It refuses the submission outright when `i2p` is the only network in Onlynet, the one case where dropping it would widen the node rather than narrow it.
- **Mempool Settings** and **RPC Settings** are plain field edits with no side effects beyond the restart.

### Generate RPC User Credentials, Delete RPC Users

Run **Generate RPC User Credentials** to give an external wallet or app its own login; dependent StartOS services do not need it. It appends an `rpcauth` entry to `bitcoin.conf` and returns the generated password once, masked and copyable — only a hash is stored, so a lost password cannot be recovered. Re-running with a username that already exists returns an error rather than replacing it, so it is safe to retry.

**Delete RPC Users** removes selected entries and is disabled when there are none. Deleting a user immediately breaks anything still authenticating as it.

### Reindex Blockchain, Reindex Chainstate

Both set a flag in `store.json` and then restart the node if it is running, or take effect at the next start if it is not; the reindex itself happens inside bitcoind. Both also clear `fullySynced`, so the Sync Complete notification fires again at the end.

**Reindex Blockchain** rebuilds the block and chainstate databases from genesis. On an archival node it re-uses the blocks on disk; on a pruned node it is equivalent to syncing from scratch, which can take weeks on modest hardware. **Reindex Chainstate** rebuilds only the chainstate and is strictly faster, and is hidden on pruned nodes, where it does not apply. Reach for either only for suspected corruption — they are safe to repeat, but each costs a full rebuild.

### Delete Peer List, Delete Transaction Index, Delete Coinstats Index

Three recovery actions for a corrupted file, each requiring the service to be stopped because bitcoind holds these open while running. Each deletes one thing and nothing else; the node recreates it on the next start.

| Action                   | Removes                  | Cost of the rebuild                          |
| ------------------------ | ------------------------ | -------------------------------------------- |
| Delete Peer List         | `peers.dat`              | None — peers are rediscovered                |
| Delete Transaction Index | `indexes/txindex`        | A full re-index over the chain on next start |
| Delete Coinstats Index   | `indexes/coinstatsindex` | A full re-index over the chain on next start |

All three are idempotent: deleting a file that is already gone succeeds.

### Download UTXO Snapshot (assumeutxo)

Bootstraps a new node from a UTXO snapshot instead of waiting out a full sync. Run it on a node that is still syncing; it is hidden once the node is fully synced, and disabled while a download is running or a snapshot is already loaded. The form asks for two things.

- **Snapshot:** block 976,000 (the default) or block 910,000. Both are in this release's `m_assumeutxo_data`, so `loadtxoutset` accepts nothing else. 976,000 leaves about 66,000 fewer blocks to sync afterwards: a tester measured roughly an hour from it to the tip, against more than a day from 910,000, whose remaining blocks include a long run of full ones. 910,000 is the same snapshot Bitcoin Core's package offers. The form pre-fills the last snapshot and source used (`lastSnapshotInput` in `store.json`), so the default applies only when there is none.
- **Source:** BitTorrent (the default), which uses the magnet link pinned in `startos/actions/assumeutxo.ts` for that height and downloads with `aria2c`, or an https URL you supply, downloaded with `curl` (https only, redirects to http refused, capped at the snapshot's exact size).

| Snapshot | File size (bytes) | File SHA-256                                                       | Torrent                                                                                  |
| -------- | ----------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| 910,000  | 9,637,809,744     | `6ac0208110d6d6c0783c50ea825aae32f5229cf1dcb63ac986543e95aa0306bf` | `btih:7019437a2b1530624b100c0795cfc5f90b8322ca`, published with bitcoin/bitcoin#33274    |
| 976,000  | 9,517,597,408     | `bfd2460a55ae1d2e94b9957ccd512ae027855feed1dbef996cfed0abebe5d123` | `btih:3cf7e4d15841f116856f6f19bf2ac15b1dbae2c3`, published with bitcoinknots/bitcoin#444 |

- **What it changes:** downloads `utxo-<height>.dat` into `tmp/snap/` on the `main` volume, checks its size and SHA-256 against the table above, waits for the header of the snapshot's base block, loads it with `loadtxoutset` as the active chainstate, and sets `snapshotInUse` in `store.json`. `loadtxoutset` then checks the UTXO set against the hash compiled into bitcoind, so the file hash is a fast early check and the compiled hash is the one that decides.
- **Cost:** the download is about 9.6 GB, and the action refuses to start with less than twice the snapshot size plus 2 GiB free, because the chainstate built from it is about as large again. BitTorrent stops after 30 minutes without progress; https stops after two minutes below 1 KB/s and retries six times. Loading takes around 20 minutes on modest hardware. It then waits up to six hours for headers to reach the snapshot height.
- **What happens next:** the action returns as soon as the download starts, so the work outlives the request; the service log shows `assumeutxo:` lines for each step. Once loaded, Blockchain Sync tracks the sync from the snapshot to the tip, and **Background Validation** tracks the blocks from genesis to the snapshot height, which the node downloads and validates in the background. When that finishes bitcoind discards the snapshot chainstate. Failure arrives as a [task](#tasks).
- **Repeat safety:** a failed download is kept in `tmp/snap/` and the next attempt resumes it; a file of the wrong size or hash is deleted. Choosing the other height deletes the first height's partial download. After a successful load the file is deleted.
- **Trust:** nothing is loaded unless both the file hash and the compiled UTXO-set hash match. Until background validation finishes, the node's view of coins below the snapshot height rests on the hash compiled into the release.

### Runtime Information

A read-only snapshot for diagnosis: peer counts split inbound and outbound, block height against synced height, sync percentage, and soft-fork and BIP9 signalling state. Requires the service to be running, changes nothing, and is free to repeat.

### Wallet — Select Wallet, Get Balance, Get Address, Send Coins, Send All Coins, Sign Message, Backup wallet, Restore wallet, Remove wallet

Knots' built-in wallet, surfaced as actions. All nine are grouped under **Wallet** and are enabled only while the running node confirms that wallet RPCs are available. A `disablewallet` setting in an `includeconf` file is reflected the same way as one in `bitcoin.conf`.

- **Select Wallet** decides which wallet every other action in the group operates on, and its description names the current selection. The default is the historical hardcoded wallet name, so an existing install is unchanged.
- **Get Balance** and **Get Address** read; Get Balance lists the trusted, untrusted-pending and immature balances as separate copyable fields, and Get Address returns a new segwit address each time, copyable and as a QR code.
- **Send Coins** and **Send All Coins** spend. Both are irreversible once broadcast, so each carries a warning naming the selected wallet. The amount (Send Coins) must be greater than 0 BTC with at most 8 decimal places, and the fee rate is in sat/vB, greater than 0 and at most 1000, with at most 3 decimal places; the form, `start-cli` and direct RPC calls all reject anything else before bitcoind is called. An amount above the wallet's balance is refused by bitcoind itself.
- **Sign Message** signs with one of the wallet's addresses. It, Send Coins and Send All Coins return the signature or transaction ID in a copyable field.
- **Backup wallet** writes the wallet to `<wallet>.dat` at the root of the `main` volume (`default.dat` for bitcoind's unnamed default wallet) **so that StartOS's own backup captures it** — the wallet's live database is not otherwise in a backup-safe state. It asks for confirmation, because it overwrites that wallet's previous backup file. **Restore wallet** reads that file back, also after confirmation, and refuses if a wallet of that name still exists; and **Remove wallet** deletes the selected wallet from the node.

### Prioritize Transaction

Raises or lowers a transaction's effective fee in this node's own mempool, using a fee delta.

- **Cost:** seconds. No restart, and only while running.
- **It affects this node only.** The delta is local mempool bookkeeping — it changes what your node prefers to include or relay, not what the network charges.

### Hidden: Auto-Configure, Create RPC Credentials

Both are `visibility: 'hidden'` — not user-facing, and never something to tell a user to run. **Auto-Configure** is how a dependent service requests configuration; the surface it can reach is deliberately narrow (block filters, `blocknotify`, `blockreservedweight`, coinstats index, bloom filters, pruning, `txindex`, enabling the wallet, ZeroMQ), and `raw` — with `rpcauth`, `whitelist`, `externalip`, and the peer lists — is unreachable from it. **Create RPC Credentials** lets a dependent register an `rpcauth` user with a password it already holds, subject to a minimum length the user cannot override.

## Tasks

One task, and it exists only to report a failure that happens after the action that caused it has already returned.

| Task                   | Severity    | Raised when                                                       | Cleared when            |
| ---------------------- | ----------- | ----------------------------------------------------------------- | ----------------------- |
| Download UTXO Snapshot | `important` | A snapshot download or load fails; the error is the task's reason | The action is run again |

`important` rather than `critical`, deliberately: a node without a snapshot syncs normally, so nothing should be blocked. The task can return — a second failed attempt raises it again with the new error.

**There is no consensus opt-in task.** The release enforces its consensus rules on mainnet without any setting.

## Health Checks

Eight checks at most. Three of them can never report a failure, because they describe the node's reachability posture rather than its health, and one never reports anything else.

| Check                   | Displayed             | Probes                                                                                                      | Grace       | Present                                    |
| ----------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------ |
| `bitcoind`              | RPC                   | Waits for `.cookie` to appear, then that the RPC port is listening                                          | SDK default | always                                     |
| `sync-progress`         | Blockchain Sync       | `getblockchaininfo` plus `getchaintips`, every 30 s (5 s while starting or failing)                         | —           | always                                     |
| `background-validation` | Background Validation | `getchainstates`, plus `getblockheader` of the snapshot base while one is unvalidated, on the same schedule | —           | always                                     |
| `index-sync`            | Index Sync            | `getindexinfo`, plus `getblockchaininfo` only while an index is behind, on the same schedule                | —           | always                                     |
| `i2pd`                  | I2P                   | i2pd's I2PControl `RouterInfo` on loopback                                                                  | 5 minutes   | while I2P is enabled                       |
| `i2p`                   | I2P                   | nothing — a `disabled` placeholder in place of the daemon check                                             | —           | while I2P is off, or excluded by `onlynet` |
| `tor`                   | Tor                   | Tor's installed and running state, and whether an onion address is published                                | —           | always                                     |
| `clearnet`              | Clearnet              | Whether a non-onion address is published                                                                    | —           | always                                     |
| `proxy`                 | RPC Proxy             | That the proxy's port is listening                                                                          | —           | always                                     |

**`bitcoind` failing** means the RPC port never opened. The cookie is deleted at the start of every run and recreated by bitcoind itself, so a check still waiting on it is one where bitcoind is not reaching the point of serving RPC — read the service logs for a startup or database error rather than looking for a networking fault.

**`sync-progress` is a progress meter, not a fault indicator.** It reports a percentage for the whole of the Initial Block Download, which legitimately runs for hours to days. It succeeds once bitcoind clears `initialblockdownload`, and also while that flag is still set if `getchaintips` reports no non-invalid tip above the active one — the flag lags a node that has in fact caught up, and a node with nothing above its tip has nothing left to fetch. It reports `starting` whenever the RPC call fails, which is normal while the node is coming up; when the failure is RPC warmup (`-28`) the message carries bitcoind's own account of what it is doing, so a long `Verifying blocks…` or the `Replaying blocks…` that follows an unclean stop is visible rather than indistinguishable from a hang. Before the first block connects it reports the height of the header chain rather than a block percentage that would sit at 0.00% for the whole of that phase. The two chain checks share one probe for their RPC calls, so both separate a node that is not answering yet — `starting` — from a call that could not be run at all or a reply that could not be parsed, which is the only condition under which either reports `failure`.

**`index-sync` is separate from `sync-progress` because the indexes are.** `getindexinfo` lists only the indexes actually enabled, so the check reports `disabled` when there are none and success when every one of them sits at the tip — the normal state throughout IBD, where an index follows block connection rather than trailing it. It goes to `loading` when one falls behind, naming the furthest behind and its height as a percentage of the chain tip. The case it exists for is enabling an index on a node that is already synced: that starts a backfill from the first block, during which `getrawtransaction`, `getblockfilter`, and `gettxoutsetinfo` answer for only the part of the chain the index has reached, while `sync-progress` reports the node fully synced. An index that is behind is working, not broken, so that reads as `loading`; the only thing that reddens this check is bitcoind failing to answer or answering with something unreadable.

**`i2pd` is the one check written to distinguish "slow" from "never".** Everything reads as starting during the five-minute grace period. Past it, an empty network database means the router never reached a reseed server and will not recover on its own; a reported router error status is surfaced with its number; and a router that has reseeded but built no tunnels yet reports `starting`, because that one does resolve itself.

**It fails closed.** The check authenticates on the loopback I2PControl port using the password as i2pd reads it from `i2pd.conf`. It reuses the token and authenticates again if i2pd rejects it after expiration or a restart. Without a router status, the check reports `starting`, not success.

The empty-network-database case is usually not an I2P fault. Reseeding resolves hostnames over the container's resolver, which is the only thing on the node that does — bitcoind resolves through Tor's SOCKS proxy — so a server whose resolver is not answering breaks I2P alone and looks like an I2P bug. `start-cli package attach bitcoind -- sh -c 'getent hosts start9.com'` separates the two: an instant failure is a resolver that is not there, a slow one is upstream servers that are not answering. The same fault shows up in the service logs as bitcoind repeating `Couldn't listen: Cannot connect to 127.0.0.1:7656`, which is the SAM bridge, not the resolver, but the same root cause — i2pd logs at `warn`, so its own account of the failure is in those logs too.

**The i2pd stream is filtered before it reaches the service log.** At `warn` a healthy router also narrates its routine network weather at ~25 lines a minute, burying bitcoind's roughly one line a minute. The daemon's stdout and stderr pass through `startos/i2pdLogFilter.ts`, which drops exactly the measured weather families: transport-session timeouts and handshake failures (`Transports`/`NTCP2`/`SSU2`), peer-database maintenance (`Profiling`/`NetDbReq`), per-stream retry mechanics (`Streaming` resends, statuses, missing remote LeaseSets), tunnel build-and-test churn (`Tunnels`/`Tunnel`/`TransitTunnel`/`TunnelMessage`), SAM per-stream teardown from bitcoind's own abandoned dials (read errors, failed naming lookups), lookups for departed peers (`Destination`/`LeaseSet`), undecryptable garlic records (`Garlic`/`ElGamal`), and i2pd 3.0's false `RouterInfo` warning for the required token. Authentication errors still pass. Every pattern is anchored to one complete known message, so any line the list has never seen still passes, and each start logs `i2pd log filter active: N known-weather families` — the way to confirm filtering is engaged. Kept on purpose, because each is failure evidence rather than weather: everything about reseeding, binding, clock skew, and router status; `SAM: Accept error` and `SAM: I2P acceptor has been reset`, the router-side signature of a SAM bridge that stopped serving; and both LeaseSet-publication complaints — `Destination: Publish confirmation was not received` and `Streaming: LeaseSet was not confirmed` — whose persistence signals real inbound-reachability trouble. Surviving router lines carry an `[i2pd] ` prefix. Dropped lines are not retained anywhere, and a dying partial line is flushed after two seconds rather than lost, so the router's last words survive a crash.

**`tor` and `clearnet` cannot fail.** Each reports `disabled` when its transport is off or excluded by `onlynet`, and otherwise success, with the message distinguishing inbound-and-outbound (an address of that kind is published on the peer interface) from outbound-only. A node with no published address is healthy; it simply cannot receive connections.

**`background-validation` only matters after a UTXO snapshot.** A loaded snapshot becomes the active chainstate, so `initialblockdownload` clears at the tip and `sync-progress` succeeds while the blocks beneath the snapshot are still being downloaded and validated. This check reads `getchainstates`: with no unvalidated snapshot chainstate it reports success ("Every block is validated"); otherwise `loading`, with the background chainstate's height as a percentage of the snapshot height. `synced-true` requires it, so Sync Complete, the dbcache reduction and clearing `snapshotInUse` wait until history is validated. Dependents that read from genesis can require it alongside `sync-progress`.

## Backups and Restore

`main` and `i2pd` are copied wholesale, each with its own exclude list rooted at the volume (a wallet may share a name with an excluded path, so no pattern may match below the root); `public` is not backed up. There is no dump step and no database engine involved. What makes the backup small is the exclude list, and what it excludes is everything the node can rebuild for itself.

- **Excluded from `main`:** `blocks/`, `chainstate/`, `chainstate.old/`, `chainstate_snapshot/`, `indexes/`, the snapshot download directory `tmp/snap/`, and `.cookie` (regenerated every start). That is the entire chain, so a backup is megabytes rather than hundreds of gigabytes. Wallet journals are kept, so a wallet caught mid-write restores consistently.
- **Excluded from `i2pd`:** the router's `netDb/`, `peerProfiles/`, `addressbook/`, `tags/`, `certificates/`, and pidfile — all re-derived by reseeding. `router.info` is derived too but is kept: restoring `router.keys` without it lands i2pd on a "malformed, creating new" path that emits one `Identity` parse error per netDb entry before it recovers.
- **Included:** `bitcoin.conf`, `store.json`, wallet files, `peers.dat`, and i2pd's own `i2pd.conf` and router keys.

**A restore does not restore a synced node.** It restores the configuration, the wallets, and the package's own state, resetting `fullySynced` and `snapshotInUse` since no chainstate comes back; the node then performs a full Initial Block Download, rebuilding whichever indexes are enabled as it goes, and the I2P router reseeds from nothing. Download UTXO Snapshot is the supported way to shorten that wait. Until the sync finishes, a restored wallet's balance is only as complete as the chain the node has actually verified.

## Limitations and Differences

1. **Blockchain data is never backed up.** A restore re-syncs the chain from the network.
2. **`rpcuser` and `rpcpassword` are not supported.** They are removed from `bitcoin.conf` on every write; authentication is the `.cookie` file or an `rpcauth` user created through the action.
3. **Two snapshots only.** Download UTXO Snapshot offers the heights compiled into the release and pinned in the package (910,000 and 976,000), from the pinned torrent or an https URL. It cannot load a file already on the server or on a shared folder.
4. **Pruning is chosen by disk size**, not asked for, and pruning forces `txindex` off.
5. **`getblock` verbosity 2 still fails for a pruned block.** The proxy intercepts verbosity 0 and 1 only. Verbosity 2 could not be answered faithfully anyway: its per-input fee fields need undo data a pruned node no longer holds.
6. **CJDNS is unavailable.** StartOS provides no CJDNS transport, so it is not offered as an `onlynet` option — though one hand-written into `bitcoin.conf` is preserved rather than dropped. Clearnet, Tor, and I2P are all fully supported.
7. **i2pd tuning is not in the StartOS UI.** Log level, bandwidth class, transit share, tunnel limits, and the web console are edited in `i2pd.conf` on the `i2pd` volume. The embedded router relays nothing for the I2P network (`notransit=true`); run the standalone i2pd service if you want to contribute transit capacity.
8. **Shutdown is allowed five minutes** to flush the databases before SIGKILL.
9. **The I2P router is emulated on riscv64**, which has no upstream i2pd image.
10. **This package follows the chain the official Bitcoin Knots release enforces**, including its proof-of-work change at block 961,640. It cannot share data with Bitcoin Core or the other bitcoind flavors past that block, and no switch between them is offered.
11. **Every Wallet action is disabled when the running node has its wallet disabled**, and all of them require the service to be running.
12. **Only the `#knots` flavor of `bitcoind` lives here.** Bitcoin Core and the other Knots flavors are separate repositories published under the same package id.

---

## Quick Reference for AI Consumers

```yaml
package_id: bitcoind
flavor: knots
image: ./Dockerfile # upstream release binaries on debian:stable-slim
architectures:
  - x86_64
  - aarch64
  - riscv64
subcontainers:
  - bitcoind-sub # the bitcoind daemon; the one to attach to
  - i2pd-sub # purplei2p/i2pd; only while I2P is enabled
  - proxy-sub # btc-rpc-proxy; fronts 8332 on every node
volumes:
  main: /root/.bitcoin
  i2pd: /home/i2pd
  public: null # not mounted by bitcoind; dependents mount it read-only (rpcVolumeId)
file_models:
  - /root/.bitcoin/bitcoin.conf
  - /root/.bitcoin/store.json
  - /home/i2pd/data/i2pd.conf
startos_managed_env_vars: []
dependencies:
  - tor # optional; a running dependency only when onion connectivity is configured
interfaces:
  rpc: { type: api, port: 8332 } # the proxy, JSON-RPC only; 58332 is bitcoind itself with REST, bridge-only (rpc-local), no interface
  peer: { type: p2p, port: 8333 } # container 58333; 58334 is bridge-only, no interface
  # zmq: no interface; 28332 and 28333 bridge-only, bound only when ZeroMQ is enabled
  i2p-console: { type: ui, port: 7070 } # only when the i2pd web console is enabled
actions:
  - mempool-config
  - peers-config
  - rpc-config
  - other-config
  - generate-rpcuser
  - delete-rpcauth
  - reindex-blockchain
  - reindex-chainstate # hidden while pruned
  - delete-peers
  - delete-txindex
  - delete-coinstats-index
  - assumeutxo # hidden once fully synced
  - runtime-info
  - autoconfig # hidden; driven by dependents
  - generate-rpc-dependent # hidden; driven by dependents
  # Wallet group: only-running, requires confirmed wallet RPC availability
  - select-wallet
  - get-balance
  - get-address
  - send-coin
  - send-all-coin
  - sign-message
  - backup-wallet
  - restore-wallet
  - remove-wallet
  - prioritise-transaction # only-running
tasks:
  - { action: assumeutxo, severity: important }
health_checks:
  - bitcoind # the daemon's ready check, displayed "RPC"
  - sync-progress # displayed "Blockchain Sync"
  - background-validation # displayed "Background Validation"
  - index-sync # displayed "Index Sync"
  - i2pd # displayed "I2P"; only while I2P is enabled
  - i2p # displayed "I2P"; the disabled placeholder otherwise
  - tor
  - clearnet
  - proxy # displayed "RPC Proxy"
```
