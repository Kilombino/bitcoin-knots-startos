import { FileHelper, VersionInfo } from '@start9labs/start-sdk'
import { bitcoinConfFile } from '../fileModels/bitcoin.conf'

const bitcoinConfText = FileHelper.string(bitcoinConfFile.path)

/**
 * Before this revision bitcoind served RPC on 8332 itself when unpruned and
 * hid behind the proxy on 127.0.0.1:58332 only when pruned, with REST off.
 * Going up needs no migration: every init rewrites the enforced keys. Going
 * down, the older package's shape would keep `rest=1` (its file model is
 * loose) and coerce `0.0.0.0:58332` to `0.0.0.0:8332` even on a pruned node,
 * where its proxy also wants 8332. Put back what that release wrote.
 */
export function rpcBindingBefore13(text: string, pruned: boolean): string {
  const lines = text
    .split('\n')
    .filter((l) => !/^[ \t]*(rpcbind|rpcallowip|rest)[ \t]*=/.test(l))
  const at = lines.findIndex((l) => /^[ \t]*rpccookiefile[ \t]*=/.test(l))
  const restore = pruned
    ? ['rpcbind=127.0.0.1:58332', 'rpcallowip=127.0.0.1/32']
    : ['rpcbind=0.0.0.0:8332', 'rpcallowip=0.0.0.0/0']
  if (at === -1) lines.unshift(...restore)
  else lines.splice(at, 0, ...restore)
  return lines.join('\n')
}

export const current = VersionInfo.of({
  version: '#knots:29.5.1:13',
  releaseNotes: {
    en_US:
      "REST for services on this server: Bitcoin now serves its REST interface on an internal-only address that dependents such as Electrs read, while the RPC interface on port 8332 answers JSON-RPC only on every node, so REST never reaches your LAN, Tor or a domain. The pruned-block proxy now fronts port 8332 on every node and fetches blocks only when the node is pruned. Download UTXO Snapshot now defaults to block 976,000, from which a node reached the tip in about an hour in testing (910,000 remains available), and remembers the last snapshot and source you used. Background Validation now measures progress by transactions rather than block height, and says when it is paused until the node reaches the tip. Settings forms work from the command line with unset fields. LICENSE is now Bitcoin Knots' own, and the instructions and documentation were corrected. Bitcoin Knots 29.5.1 is unchanged.",
    es_ES:
      'REST para los servicios de este servidor: Bitcoin sirve ahora su interfaz REST en una dirección solo interna que leen dependientes como Electrs, mientras que la interfaz RPC del puerto 8332 responde solo JSON-RPC en todos los nodos, así que REST nunca llega a tu red local, a Tor ni a un dominio. El proxy de bloques podados atiende ahora el puerto 8332 en todos los nodos y solo pide bloques cuando el nodo está podado. Descargar instantánea UTXO usa por defecto el bloque 976.000, desde el que un nodo llegó a la punta en cerca de una hora en las pruebas (910.000 sigue disponible), y recuerda la última instantánea y fuente que usaste. Validación en segundo plano mide ahora el progreso por transacciones y no por altura de bloque, e indica cuándo está en pausa hasta que el nodo llegue a la punta. Los formularios de ajustes funcionan desde la línea de comandos con campos sin valor. El LICENSE es ahora el de Bitcoin Knots, y se corrigieron las instrucciones y la documentación. Bitcoin Knots 29.5.1 no cambia.',
    de_DE:
      'REST für Dienste auf diesem Server: Bitcoin stellt seine REST-Schnittstelle jetzt auf einer nur intern erreichbaren Adresse bereit, die abhängige Dienste wie Electrs lesen, während die RPC-Schnittstelle auf Port 8332 auf jedem Knoten nur JSON-RPC beantwortet, sodass REST nie Ihr LAN, Tor oder eine Domain erreicht. Der Proxy für geprunte Blöcke bedient Port 8332 jetzt auf jedem Knoten und ruft Blöcke nur ab, wenn der Knoten geprunt ist. UTXO-Snapshot herunterladen nutzt standardmäßig Block 976.000, von dem aus ein Knoten im Test in etwa einer Stunde die Spitze erreichte (910.000 bleibt verfügbar), und merkt sich den zuletzt verwendeten Snapshot und die Quelle. Hintergrundvalidierung misst den Fortschritt jetzt nach Transaktionen statt nach Blockhöhe und zeigt an, wenn sie pausiert, bis der Knoten die Spitze erreicht. Einstellungsformulare funktionieren auf der Kommandozeile auch mit nicht gesetzten Feldern. LICENSE ist jetzt die von Bitcoin Knots, und Anleitung und Dokumentation wurden korrigiert. Bitcoin Knots 29.5.1 bleibt unverändert.',
    pl_PL:
      'REST dla usług na tym serwerze: Bitcoin udostępnia teraz interfejs REST pod adresem wyłącznie wewnętrznym, z którego korzystają usługi zależne, takie jak Electrs, a interfejs RPC na porcie 8332 odpowiada na każdym węźle tylko na JSON-RPC, więc REST nigdy nie trafia do sieci lokalnej, Tora ani domeny. Proxy przyciętych bloków obsługuje teraz port 8332 na każdym węźle i pobiera bloki tylko wtedy, gdy węzeł jest przycięty. Pobieranie migawki UTXO domyślnie używa bloku 976 000, od którego węzeł w testach dotarł do szczytu łańcucha w około godzinę (910 000 nadal jest dostępna), i zapamiętuje ostatnio użytą migawkę i źródło. Walidacja w tle mierzy teraz postęp według transakcji, a nie wysokości bloku, i informuje, kiedy czeka, aż węzeł dotrze do szczytu. Formularze ustawień działają z wiersza poleceń także z nieustawionymi polami. LICENSE to teraz licencja Bitcoin Knots, a instrukcje i dokumentację poprawiono. Bitcoin Knots 29.5.1 pozostaje bez zmian.',
    fr_FR:
      "REST pour les services de ce serveur : Bitcoin sert désormais son interface REST sur une adresse uniquement interne que lisent des services dépendants comme Electrs, tandis que l'interface RPC du port 8332 ne répond qu'au JSON-RPC sur tous les nœuds, si bien que REST n'atteint jamais votre réseau local, Tor ou un domaine. Le proxy des blocs élagués sert désormais le port 8332 sur tous les nœuds et ne récupère des blocs que si le nœud est élagué. Télécharger l'instantané UTXO utilise par défaut le bloc 976 000, à partir duquel un nœud a atteint la pointe en une heure environ lors des tests (910 000 reste disponible), et retient le dernier instantané et la dernière source utilisés. Validation en arrière-plan mesure désormais la progression en transactions plutôt qu'en hauteur de bloc, et indique quand elle est en pause jusqu'à ce que le nœud atteigne la pointe. Les formulaires de réglages fonctionnent en ligne de commande avec des champs non renseignés. LICENSE est désormais celle de Bitcoin Knots, et les instructions et la documentation ont été corrigées. Bitcoin Knots 29.5.1 ne change pas.",
  },
  migrations: {
    // Every init rewrites the enforced RPC keys; nothing to do going up.
    up: async () => {},
    down: async ({ effects }) => {
      const conf = await bitcoinConfFile.read().once()
      await bitcoinConfText.update(effects, (text) =>
        text === null ? null : rpcBindingBefore13(text, !!conf?.prune),
      )
    },
  },
})
