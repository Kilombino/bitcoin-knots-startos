# Updating

## Bitcoin Knots

Releases are tagged `v<X.Y.Z>.knots<YYYYMMDD>` in <https://github.com/bitcoinknots/bitcoin/tags>; skip `rc` tags. The binaries are at `https://bitcoinknots.org/files/<major>.x/<X.Y.Z>.knots<YYYYMMDD>/`.

The pin is the `VERSION` build arg in `images.bitcoind.source.dockerBuild.buildArgs` (`startos/manifest/index.ts`), with `PATH_VERSION` the `<major>.x` directory. The `Dockerfile` downloads the release and verifies `SHA256SUMS.asc` against a 3-of-7 quorum of the builders in `assets/release-keys/` (`PINNED_FINGERPRINTS`). Before bumping, check the quorum still holds for the new release: import `assets/release-keys/*.asc` into an empty `GNUPGHOME` and count the distinct `VALIDSIG` primaries that follow a `GOODSIG` in `gpg --verify --status-fd 1 SHA256SUMS.asc SHA256SUMS`. If a key has expired, refresh it from `builder-keys/` in <https://github.com/bitcoinknots/guix.sigs> (branch `knots`) with `gpg --export-options export-minimal`.

**Version mapping.** The package version keeps `<X.Y.Z>` and drops `.knots<YYYYMMDD>`: that suffix names the Knots release series and stays the same across its point releases (29.4 to 29.5.1 all carry `knots20260508`), so `<X.Y.Z>` alone keeps distinct releases distinct and ordered. If a new series ever reuses an `<X.Y.Z>`, map it here before releasing.

**Snapshots.** `startos/actions/assumeutxo.ts` pins the snapshot heights, block hashes, file sizes, SHA-256s and magnet links. A height must be in the new release's `m_assumeutxo_data` (`src/kernel/chainparams.cpp`, mainnet); when a release adds one, add its file there only once its SHA-256 is published or reproduced and the file has loaded.

## btc-rpc-proxy

`images.proxy.source.dockerTag`, paulscode's build of Start9's btc-rpc-proxy (github.com/paulscode/btc-rpc-proxy), pinned by digest: `paulscode/btc-rpc-proxy:v<version>-blake2b.<n>@sha256:…`. Its block checks hash headers as Bitcoin Knots does; Start9's own image (`ghcr.io/start9labs/btc-rpc-proxy`) does not, so a pruned node behind it could not serve blocks it has pruned. Take a new release only once paulscode publishes the matching tag.

## Python

`images.python.source.dockerTag`, the official `python:<version>-alpine` image on Docker Hub.

## i2pd

`images.i2pd.source.dockerTag`, `purplei2p/i2pd:release-<version>` on Docker Hub; releases at <https://github.com/PurpleI2P/i2pd/releases>. `startos/i2pdLogFilter.ts`'s drop list matches the pinned image's exact log wording: after a bump, check the new image's messages against it and fold reworded ones into the list and `test/i2pdLogFilter.test.ts`. The filter and its test ship verbatim in `bitcoin-core-startos` and the other bitcoind flavors; take their updates when they change it.
