# Bitcoin Knots for StartOS, in Kilombino's registry

The StartOS package of **Bitcoin Knots 29.5.1** (`bitcoind`, flavor
`#knots:29.5.1:4`), a full node that follows the BLAKE2b chain, offered in
[registry.kilombino.com](https://registry.kilombino.com) beside Kilombino's
other apps (Lightning XBT, DATUM, MRR Command Center).

**Bitcoin Knots itself is not changed** (v29.5.1.knots20260508, the same
binary, checked by the Dockerfile against Luke's signed `SHA256SUMS`). The
package is Horizon's official `v29.5.1.knots20260508-3`
([Horizon-btc/knots-startos](https://github.com/Horizon-btc/knots-startos), commit
`5ad4fb3`, which already carries the better assumeUTXO checks of
[#67](https://github.com/Horizon-btc/knots-startos/pull/67)) plus one change to
the UTXO snapshot (assumeutxo) action: it accepts a **magnet link** as well as
an http(s) URL, downloads it with `aria2c` (added to the image) and defaults to
the torrent of `utxo-976000.dat` from
[bitcoinknots/bitcoin#444](https://github.com/bitcoinknots/bitcoin/pull/444),
so nobody has to host a 9.5 GB file over HTTPS. Source: branch
[`magnet-29.5.1-4`](https://github.com/Kilombino/knots-startos/tree/magnet-29.5.1-4)
of Kilombino/knots-startos. Built for x86_64 and aarch64 and signed with
Kilombino's key. Needs StartOS 0.4.2 or later. I2P is Horizon's separate,
optional `i2pd` package. riscv64 stays on `#knots:29.5.1:2`.

The revision number is `:4` so that it never collides with a Horizon
revision that has different contents (our earlier `:3` and Horizon's `:3`
were two different packages with the same number).

**In `v29.5.1_2` and earlier nothing in the software is changed.** It is the `.s9pk` that Horizon publishes in
[Horizon-btc/knots-startos](https://github.com/Horizon-btc/knots-startos/releases/tag/v29.5.1.knots20260508)
and lists in the start9.mempool.guide registry, checked against its published
SHA-256 (`30b4d7f4…3595`) and Horizon's GPG signature (key `FA651CDD56832225FEA35B4EA1E0862F6A7AC6AE`) and re-signed with Kilombino's key, so StartOS
does not ask you to trust another signer. The only edits are in the manifest: `packageRepo`
(capitalisation of Horizon's repository URL) and the release notes (Horizon's
one line, expanded with the consensus change and the fixes in Knots' own
release notes); editing it re-signs it. Needs StartOS 0.4.2 or later.
I2P is now Horizon's separate, optional `i2pd` package.

All credit to Bitcoin Knots (Luke Dashjr and contributors,
[bitcoinknots/bitcoin](https://github.com/bitcoinknots/bitcoin)) and to
Horizon for the package. Licence: MIT, as upstream.

## Releases

- `v29.5.1_4`: `bitcoind_x86_64.s9pk` and `bitcoind_aarch64.s9pk`, Horizon's
  `v29.5.1.knots20260508-3` (`5ad4fb3`) plus the magnet link download above,
  signed with Kilombino's key (Bitcoin Knots 29.5.1 unchanged, StartOS SDK
  4.1.0, needs StartOS 0.4.2). Tested on StartOS 0.4.2 (x86_64): update from
  our `:3` OK; on an empty node the action with the default magnet had the
  snapshot in use in 23 minutes. riscv64 stays on `v29.5.1_2`. Supersedes
  `v29.5.1_3`.

- `v29.5.1_3`: `bitcoind_x86_64.s9pk` (x86_64 only), Horizon's package at
  `d768f36` plus the two assumeutxo changes above, signed with Kilombino's
  key (Bitcoin Knots 29.5.1 unchanged, StartOS SDK 4.1.0, needs StartOS
  0.4.2). Tested on StartOS 0.4.2: update from `:2` OK; on an empty node the
  action with the default magnet had the snapshot active in 33 minutes.
  aarch64 and riscv64 stay on `v29.5.1_2`.

- `v29.5.1_2`: `bitcoind.s9pk` (aarch64, riscv64, x86_64), re-signed from
  Horizon's v29.5.1.knots20260508 (Bitcoin Knots 29.5.1, StartOS SDK 4.1.0).
  Consensus: BIP110's BAN_ANNEX now also applies to spends of outputs created
  before block 961640 (no annex was used since 961640, so no reorg);
  CVE-2026-117348 fixed; spam filter improvements.

- `v29.5_3`: `bitcoind.s9pk` (aarch64, riscv64, x86_64), re-signed from
  Horizon's v29.5.knots20260508 (Bitcoin Knots 29.5, StartOS SDK 4.0.0).

- `v29.4.3_1`: `bitcoind.s9pk` (aarch64, riscv64, x86_64), re-signed from
  Horizon's v29.4.3.knots20260508.
