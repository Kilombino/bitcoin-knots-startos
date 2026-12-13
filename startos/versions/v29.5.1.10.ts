import { FileHelper, IMPOSSIBLE, T, VersionInfo } from '@start9labs/start-sdk'
import {
  bitcoinConfFile,
  decodeLegacyBitcoinConf,
} from '../fileModels/bitcoin.conf'
import { i2PSamAddress } from '../utils'

const bitcoinConfText = FileHelper.string(bitcoinConfFile.path)

type Migration = { effects: T.Effects }

/**
 * Every earlier `#knots` release, and `#knotsrdts`, wrote bitcoin.conf with
 * FileHelper.ini. Its quoting differs from the verbatim writer this package
 * uses, so decode those values once; lines it did not encode pass through.
 */
const rewriteConf = async ({ effects }: Migration) => {
  await bitcoinConfText.update(effects, (text) =>
    text === null ? null : decodeLegacyBitcoinConf(text),
  )
}

/**
 * Up to #knots:29.5.1:4 the node reached I2P through the separate I2Pd
 * service, passing its SAM address on the command line whenever `onlynet`
 * did not exclude i2p, so bitcoin.conf carries no `i2psam`. This package runs
 * its own router, switched on by `i2psam`, as on a fresh install. Keep I2P on
 * where the old package would have used it; without this the file model would
 * also drop `onlynet=i2p`.
 */
const keepI2p = async ({ effects }: Migration) => {
  const text = await bitcoinConfText.read().once()
  if (text === null) return
  const onlynet = [...text.matchAll(/^[ \t]*onlynet[ \t]*=[ \t]*(\S+)/gm)].map(
    (m) => m[1],
  )
  if (onlynet.length === 0 || onlynet.includes('i2p'))
    await bitcoinConfFile.merge(effects, { raw: { i2psam: i2PSamAddress } })
}

const fromLegacyKnots = async (options: Migration) => {
  await rewriteConf(options)
  await keepI2p(options)
}

export const v29_5_1_10 = VersionInfo.of({
  version: '#knots:29.5.1:10',
  releaseNotes: {
    en_US:
      'Rebuilt on StartOS SDK 5.0.1, which requires StartOS 0.4.3 or newer. Bitcoin Knots 29.5.1 is unchanged. The node now runs its own I2P router instead of depending on the I2Pd service. Download UTXO Snapshot offers the 910,000 and 976,000 snapshots over BitTorrent or https and checks the file against its known SHA-256 before loading it, and a new Background Validation health check shows how far the blocks beneath the snapshot have been validated. Snapshot data is no longer included in backups. Mempool settings gain Reject Dead Branches and Reject BPUB.',
    es_ES:
      'Reconstruido con el SDK 5.0.1 de StartOS, que requiere StartOS 0.4.3 o posterior. Bitcoin Knots 29.5.1 no cambia. El nodo ahora usa su propio enrutador I2P en lugar de depender del servicio I2Pd. Descargar instantánea UTXO ofrece las instantáneas de 910.000 y 976.000 por BitTorrent o https y comprueba el archivo contra su SHA-256 conocido antes de cargarlo, y una nueva comprobación de estado, Validación en segundo plano, muestra cuánto se ha validado de los bloques por debajo de la instantánea. Los datos de la instantánea ya no se incluyen en las copias de seguridad. Los ajustes del mempool incorporan Rechazar ramas muertas y Rechazar BPUB.',
    de_DE:
      'Mit StartOS SDK 5.0.1 neu gebaut, das StartOS 0.4.3 oder neuer erfordert. Bitcoin Knots 29.5.1 bleibt unverändert. Der Knoten betreibt jetzt seinen eigenen I2P-Router, statt vom I2Pd-Dienst abzuhängen. UTXO-Snapshot herunterladen bietet die Snapshots 910.000 und 976.000 über BitTorrent oder https an und prüft die Datei vor dem Laden gegen ihren bekannten SHA-256, und die neue Statusprüfung Hintergrundvalidierung zeigt, wie weit die Blöcke unterhalb des Snapshots validiert sind. Snapshot-Daten sind nicht mehr Teil von Backups. Die Mempool-Einstellungen erhalten Tote Zweige ablehnen und BPUB ablehnen.',
    pl_PL:
      'Przebudowano z użyciem StartOS SDK 5.0.1, który wymaga StartOS 0.4.3 lub nowszego. Bitcoin Knots 29.5.1 pozostaje bez zmian. Węzeł korzysta teraz z własnego routera I2P zamiast zależeć od usługi I2Pd. Pobieranie migawki UTXO oferuje migawki 910 000 i 976 000 przez BitTorrent lub https i przed załadowaniem sprawdza plik z jego znanym SHA-256, a nowa kontrola stanu Walidacja w tle pokazuje, jak daleko zweryfikowano bloki poniżej migawki. Dane migawki nie są już dołączane do kopii zapasowych. Ustawienia mempoola zyskują Odrzucać martwe gałęzie i Odrzucać BPUB.',
    fr_FR:
      "Reconstruit avec le SDK 5.0.1 de StartOS, qui nécessite StartOS 0.4.3 ou une version ultérieure. Bitcoin Knots 29.5.1 ne change pas. Le nœud utilise désormais son propre routeur I2P au lieu de dépendre du service I2Pd. Télécharger l'instantané UTXO propose les instantanés 910 000 et 976 000 par BitTorrent ou https et vérifie le fichier avec son SHA-256 connu avant de le charger, et une nouvelle vérification d'état, Validation en arrière-plan, indique jusqu'où les blocs sous l'instantané ont été validés. Les données de l'instantané ne sont plus incluses dans les sauvegardes. Les réglages du mempool gagnent Rejeter les branches mortes et Rejeter BPUB.",
  },
  migrations: {
    up: fromLegacyKnots,
    down: IMPOSSIBLE,
    other: {
      // The retired "Bitcoin Knots plus BIP-110" flavor ran Knots 29.3 on the
      // chain this one follows, and wrote bitcoin.conf with FileHelper.ini.
      ['^#knotsrdts:29.3']: {
        up: fromLegacyKnots,
      },
    },
  },
})
