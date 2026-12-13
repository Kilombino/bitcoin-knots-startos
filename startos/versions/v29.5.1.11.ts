import { VersionInfo } from '@start9labs/start-sdk'

export const v29_5_1_11 = VersionInfo.of({
  version: '#knots:29.5.1:11',
  releaseNotes: {
    en_US:
      'The RPC proxy is now the paulscode build of btc-rpc-proxy 0.8.5, which checks block hashes the same way as Bitcoin Knots, so a pruned node can fetch and verify the blocks it no longer stores. Bitcoin Knots 29.5.1 is unchanged.',
    es_ES:
      'El proxy RPC es ahora la compilación de paulscode de btc-rpc-proxy 0.8.5, que comprueba el hash de los bloques igual que Bitcoin Knots, para que un nodo podado pueda pedir y verificar los bloques que ya no guarda. Bitcoin Knots 29.5.1 no cambia.',
    de_DE:
      'Der RPC-Proxy ist jetzt der paulscode-Build von btc-rpc-proxy 0.8.5, der Block-Hashes genauso prüft wie Bitcoin Knots, sodass ein geprunter Knoten Blöcke, die er nicht mehr speichert, abrufen und verifizieren kann. Bitcoin Knots 29.5.1 bleibt unverändert.',
    pl_PL:
      'Proxy RPC to teraz kompilacja paulscode btc-rpc-proxy 0.8.5, która sprawdza hashe bloków tak samo jak Bitcoin Knots, dzięki czemu przycięty węzeł może pobierać i weryfikować bloki, których już nie przechowuje. Bitcoin Knots 29.5.1 pozostaje bez zmian.',
    fr_FR:
      "Le proxy RPC est désormais la compilation paulscode de btc-rpc-proxy 0.8.5, qui vérifie les hachages de blocs comme Bitcoin Knots : un nœud élagué peut récupérer et vérifier les blocs qu'il ne conserve plus. Bitcoin Knots 29.5.1 ne change pas.",
  },
  migrations: {
    up: async () => {},
    down: async () => {},
  },
})
