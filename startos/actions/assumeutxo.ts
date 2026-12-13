import { sdk } from '../sdk'
import { bitcoinConfFile } from '../fileModels/bitcoin.conf'
import {
  bitcoinCliArgs,
  bitcoinMounts,
  rootDir,
  snapshotDownloadDir,
  snapshotDownloadMount,
} from '../utils'
import * as fs from 'fs/promises'
import { SubContainer } from '@start9labs/start-sdk'
import { manifest } from '../manifest'
import { storeJson } from '../fileModels/store.json'
import { i18n } from '../i18n'

const { Value, Variants, InputSpec } = sdk

/**
 * The UTXO snapshots this package offers. Each height is one this Bitcoin
 * Knots release carries in its chainparams (`m_assumeutxo_data`), so
 * `loadtxoutset` itself rejects a file whose UTXO set does not hash to the
 * value compiled into the binary. `sha256` and `size` describe the file and
 * let the action refuse a corrupt or substituted download before the node
 * spends twenty minutes reading it.
 *
 * - 910,000 is below block 961,640, so it is history shared with Bitcoin
 *   Core. Its torrent is the one published with Bitcoin
 *   Core's 30.0 chainparams (bitcoin/bitcoin#33274); the SHA-256 was taken
 *   from that download after this Knots release accepted it.
 * - 976,000 is above it. File, hash and torrent were published
 *   with bitcoinknots/bitcoin#444, where reviewers reproduced the file byte
 *   for byte.
 */
export const snapshots = {
  '910000': {
    height: 910_000,
    blockhash:
      '0000000000000000000108970acb9522ffd516eae17acddcb1bd16469194a821',
    sha256: '6ac0208110d6d6c0783c50ea825aae32f5229cf1dcb63ac986543e95aa0306bf',
    size: 9_637_809_744,
    magnet:
      'magnet:?xt=urn:btih:7019437a2b1530624b100c0795cfc5f90b8322ca&dn=utxo-910000.dat&tr=udp%3A%2F%2Ftracker.openbittorrent.com%3A80&tr=udp%3A%2F%2Ftracker.opentrackr.org%3A1337&tr=udp%3A%2F%2Ftracker.coppersurfer.tk%3A6969&tr=udp%3A%2F%2Ftracker.leechers-paradise.org%3A6969&tr=udp%3A%2F%2Fexplodie.org%3A6969&tr=udp%3A%2F%2Ftracker.torrent.eu.org%3A451&tr=udp%3A%2F%2Fbitcoin.sprovoost.nl%3A6969',
  },
  '976000': {
    height: 976_000,
    blockhash:
      '000000000000000098441aee029573795681eb1602c75271e809b136e9217373',
    sha256: 'bfd2460a55ae1d2e94b9957ccd512ae027855feed1dbef996cfed0abebe5d123',
    size: 9_517_597_408,
    magnet:
      'magnet:?xt=urn:btih:3cf7e4d15841f116856f6f19bf2ac15b1dbae2c3&dn=utxo-976000.dat&xl=9517597408&tr=udp%3A%2F%2Ftracker.opentrackr.org%3A1337%2Fannounce&tr=udp%3A%2F%2Fopen.stealth.si%3A80%2Fannounce&tr=udp%3A%2F%2Ftracker.torrent.eu.org%3A451%2Fannounce&tr=udp%3A%2F%2Fexodus.desync.com%3A6969%2Fannounce',
  },
} as const

type SnapshotId = keyof typeof snapshots

/** Room for the download plus the chainstate loadtxoutset builds from it. */
const requiredFreeBytes = (size: number) => 2 * size + 2 * 1024 ** 3
const downloadAttempts = 6

let assumeutxoSubc: SubContainer<typeof manifest> | null = null
let assumeutxoPromise: Promise<void> | null = null
let retriggerActionMetadata: (() => void) | undefined

const assumeutxoInputSpec = InputSpec.of({
  snapshot: Value.select({
    name: i18n('Snapshot'),
    description: i18n(
      'The block height of the UTXO snapshot to load. Both are compiled into this Bitcoin Knots release. 976,000 leaves fewer blocks to download after loading.',
    ),
    default: '910000',
    values: {
      '910000': i18n('Block 910,000'),
      '976000': i18n('Block 976,000'),
    },
  }),
  source: Value.union({
    name: i18n('Source'),
    description: i18n(
      'BitTorrent uses the magnet link built into this package for the chosen snapshot. An https URL must serve exactly that snapshot file.',
    ),
    default: 'torrent',
    variants: Variants.of({
      torrent: {
        name: i18n('BitTorrent'),
        spec: InputSpec.of({}),
      },
      https: {
        name: i18n('https URL'),
        spec: InputSpec.of({
          url: Value.text({
            name: i18n('UTXO Snapshot URL'),
            description: i18n(
              'An https URL serving the snapshot file for the chosen height',
            ),
            required: true,
            default: null,
            placeholder: 'https://example.com/utxo-910000.dat',
            inputmode: 'url',
            patterns: [
              {
                regex: '^https://\\S+\\.dat(\\?\\S*)?$',
                description: i18n('Must be an https URL ending in .dat'),
              },
            ],
          }),
        }),
      },
    }),
  }),
})

export const assumeutxo = sdk.Action.withInput(
  // id
  'assumeutxo',

  // metadata
  async ({ effects }) => {
    retriggerActionMetadata = effects.constRetry
    const { snapshotInUse, fullySynced } = (await storeJson
      .read()
      .const(effects)) || {
      snapshotInUse: false,
      fullySynced: false,
    }
    return {
      name: i18n('Download UTXO Snapshot (assumeutxo)'),
      description: i18n(
        'Start a new node from a UTXO snapshot instead of from block 0. The node downloads the snapshot, checks the file against its known SHA-256, and loads it; Bitcoin Knots then checks its contents against the hash compiled into the release. The node syncs from the snapshot to the tip and is usable from there, while it downloads and validates every block below the snapshot in the background.',
      ),
      warning: i18n(
        'The download is about 9.6 GB and the node needs about twice that free while it loads the snapshot. Until background validation finishes, balances rest on the snapshot hash compiled into Bitcoin Knots.',
      ),
      allowedStatuses: 'only-running',
      group: null,
      visibility: assumeutxoPromise
        ? { disabled: i18n('Download in progress...') }
        : snapshotInUse
          ? { disabled: i18n('Snapshot in use') }
          : fullySynced
            ? 'hidden'
            : 'enabled',
    }
  },

  assumeutxoInputSpec,

  // A retry after a failed attempt opens with the same snapshot and source.
  async ({ effects }) => {
    const last =
      (await storeJson.read((s) => s.lastSnapshotInput).once()) ?? null
    if (!last || !(last.snapshot in snapshots)) return {}
    return {
      snapshot: last.snapshot as SnapshotId,
      source:
        last.source.selection === 'https'
          ? {
              selection: 'https' as const,
              value: { url: last.source.url ?? '' },
            }
          : { selection: 'torrent' as const, value: {} },
    }
  },

  // execution function
  async ({ effects, input }) => {
    if (assumeutxoSubc || assumeutxoPromise)
      throw new Error('already in progress')

    const snapshot = snapshots[input.snapshot as SnapshotId]
    await storeJson.merge(effects, {
      lastSnapshotInput: {
        snapshot: input.snapshot,
        source: {
          selection: input.source.selection,
          url:
            input.source.selection === 'https'
              ? input.source.value.url.trim()
              : null,
        },
      },
    })
    const fileName = `utxo-${snapshot.height}.dat`
    const containerFile = `/${snapshotDownloadDir}/${fileName}`

    assumeutxoSubc = await sdk.SubContainer.eager(
      effects,
      { imageId: 'bitcoind' },
      bitcoinMounts.mountVolume({
        volume: sdk.volumes.main,
        subpath: snapshotDownloadMount,
        mountpoint: `/${snapshotDownloadMount}`,
        readonly: false,
      }),
      'assumeutxo',
    )

    assumeutxoPromise = (async () => {
      const subc = assumeutxoSubc!
      const rootfs = await subc.rootfs
      const downloadDir = `${rootfs}/${snapshotDownloadDir}`
      const hostFile = `${rootfs}${containerFile}`
      // A partial download is kept for the next attempt to resume, unless it
      // turned out to be the wrong file.
      let discardDownload = false
      let progressTimer: ReturnType<typeof setInterval> | undefined

      try {
        const conf = (await bitcoinConfFile.read().once())!
        await fs.mkdir(downloadDir, { recursive: true })
        // Only this snapshot's file (and aria2's control file) may stay.
        for (const entry of await fs.readdir(downloadDir))
          if (entry !== fileName && entry !== `${fileName}.aria2`)
            await fs.rm(`${downloadDir}/${entry}`, {
              recursive: true,
              force: true,
            })

        const have = await fs
          .stat(hostFile)
          .then((s) => s.size)
          .catch(() => 0)
        const { bavail, bsize } = await fs.statfs(downloadDir)
        const needed = requiredFreeBytes(snapshot.size) - have
        if (bavail * bsize < needed)
          throw new Error(
            `not enough free disk space: the snapshot needs ${(needed / 1024 ** 3).toFixed(1)} GiB free, and ${(
              (bavail * bsize) /
              1024 ** 3
            ).toFixed(1)} GiB is`,
          )

        console.log(
          `assumeutxo: downloading ${fileName} (${snapshot.size} bytes) over ${input.source.selection}`,
        )
        // Neither aria2 nor curl prints progress here, so log it once a
        // minute. Allocated blocks, not the size: a torrent writes pieces out
        // of order into a sparse file.
        progressTimer = setInterval(() => {
          fs.stat(hostFile)
            .then((s) =>
              console.log(
                `assumeutxo: downloaded ${(Math.min(s.blocks * 512, snapshot.size) / 1024 ** 3).toFixed(2)} of ${(snapshot.size / 1024 ** 3).toFixed(2)} GiB (${((Math.min(s.blocks * 512, snapshot.size) / snapshot.size) * 100).toFixed(1)}%)`,
              ),
            )
            .catch(() => {})
        }, 60_000)
        if (input.source.selection === 'torrent') {
          // aria2 checks every piece against the torrent's own hashes and
          // resumes from its control file. Seeding is off: the action exits
          // as soon as the file is complete.
          await subc.execFail(
            [
              'aria2c',
              `--dir=/${snapshotDownloadDir}`,
              '--seed-time=0',
              '--file-allocation=none',
              '--auto-file-renaming=false',
              '--allow-overwrite=true',
              '--bt-stop-timeout=1800',
              '--summary-interval=0',
              '--console-log-level=warn',
              '--max-upload-limit=1M',
              snapshot.magnet,
            ],
            { timeout: null },
          )
        } else {
          for (let attempt = 1; ; attempt++) {
            const sofar = await fs
              .stat(hostFile)
              .then((s) => s.size)
              .catch(() => 0)
            if (sofar > snapshot.size) {
              discardDownload = true
              throw new Error('the download is larger than the snapshot')
            }
            if (sofar === snapshot.size) break
            // No overall timeout — a full snapshot legitimately takes hours —
            // so the speed floor is what bounds a wedged transfer.
            const res = await subc.exec(
              [
                'curl',
                '-fsSL',
                '--globoff',
                '--proto',
                '=https',
                '--proto-redir',
                '=https',
                '--max-filesize',
                String(snapshot.size - sofar),
                '--connect-timeout',
                '30',
                '--speed-limit',
                '1024',
                '--speed-time',
                '120',
                '--continue-at',
                '-',
                '-o',
                containerFile,
                input.source.value.url.trim(),
              ],
              { timeout: null },
            )
            if (res.exitCode === 0) break
            // 63: the response would exceed --max-filesize.
            if (res.exitCode === 63) discardDownload = true
            if (res.exitCode === 63 || attempt === downloadAttempts)
              throw new Error(
                `curl exited ${res.exitCode}: ${String(res.stderr).trim()}`,
              )
            await new Promise((resolve) => setTimeout(resolve, 10_000))
          }
        }

        clearInterval(progressTimer)
        const size = (await fs.stat(hostFile)).size
        if (size !== snapshot.size) {
          discardDownload = true
          throw new Error(
            `${fileName} is ${size} bytes; the snapshot is ${snapshot.size}`,
          )
        }
        console.log(`assumeutxo: checking the SHA-256 of ${fileName}`)
        const sum = await subc.execFail(['sha256sum', containerFile], {
          timeout: null,
        })
        const digest = String(sum.stdout).trim().split(/\s+/)[0]
        if (digest !== snapshot.sha256) {
          discardDownload = true
          throw new Error(
            `${fileName} has SHA-256 ${digest}; the snapshot's is ${snapshot.sha256}`,
          )
        }

        // loadtxoutset needs the header of the snapshot's base block.
        const headersDeadline = Date.now() + 6 * 60 * 60 * 1000
        while (true) {
          const res = await subc.exec([
            ...bitcoinCliArgs({ prune: !!conf.prune }),
            'getblockheader',
            snapshot.blockhash,
          ])
          if (res.exitCode === 0) break
          if (Date.now() > headersDeadline)
            throw new Error(
              `headers never reached block ${snapshot.height}: ${String(res.stderr)}`,
            )
          await new Promise((resolve) => setTimeout(resolve, 10_000))
        }

        console.log(`assumeutxo: loading ${fileName}`)
        await subc.execFail(
          [
            ...bitcoinCliArgs({ prune: !!conf.prune }),
            '-rpcclienttimeout=0',
            'loadtxoutset',
            `${rootDir}${containerFile}`,
          ],
          { timeout: null },
        )
        // loadtxoutset has consumed it.
        discardDownload = true
        await storeJson.merge(effects, { snapshotInUse: true })
        console.log(`assumeutxo: snapshot ${snapshot.height} loaded`)
      } catch (e) {
        console.log('Error loading snapshot:\n', e)
        await sdk.action.createOwnTask(effects, assumeutxo, 'important', {
          reason: i18n(
            'Previous attempt to download Snapshot failed: ${error}',
            {
              error: e instanceof Error ? e.message : String(e),
            },
          ),
        })
      } finally {
        clearInterval(progressTimer)
        if (discardDownload)
          await fs
            .rm(downloadDir, { recursive: true, force: true })
            .catch(console.error)
        await subc.destroy()
        assumeutxoSubc = null
        assumeutxoPromise = null
        retriggerActionMetadata?.()
      }
    })()

    retriggerActionMetadata?.()

    return {
      version: '1',
      title: i18n('Success'),
      message: i18n(
        'Snapshot download in progress. Once the file is downloaded and its SHA-256 checked, the node loads it as the active chainstate and syncs from the snapshot to the tip. Blocks from genesis to the snapshot height are validated in the background; the Background Validation health check shows how far it has got.',
      ),
      result: null,
    }
  },
)
