import { VersionInfo } from '@start9labs/start-sdk'

export const v29_5_1_12 = VersionInfo.of({
  version: '#knots:29.5.1:12',
  releaseNotes: {
    en_US:
      'Download UTXO Snapshot now logs its progress once a minute. Background Validation no longer reports every block as validated on a node that never loaded a snapshot: it says no snapshot is in use. Bitcoin Knots 29.5.1 is unchanged.',
    es_ES:
      'Descargar instantánea UTXO muestra ahora su progreso en el registro cada minuto. Validación en segundo plano ya no dice que todos los bloques están validados en un nodo que nunca cargó una instantánea: indica que no se usa ninguna. Bitcoin Knots 29.5.1 no cambia.',
    de_DE:
      'UTXO-Snapshot herunterladen protokolliert jetzt einmal pro Minute den Fortschritt. Hintergrundvalidierung meldet auf einem Knoten, der nie einen Snapshot geladen hat, nicht mehr alle Blöcke als validiert, sondern dass kein Snapshot verwendet wird. Bitcoin Knots 29.5.1 bleibt unverändert.',
    pl_PL:
      'Pobieranie migawki UTXO zapisuje teraz postęp w logu co minutę. Walidacja w tle nie twierdzi już, że wszystkie bloki są zweryfikowane na węźle, który nigdy nie załadował migawki: informuje, że żadna migawka nie jest używana. Bitcoin Knots 29.5.1 pozostaje bez zmian.',
    fr_FR:
      "Télécharger l'instantané UTXO indique désormais sa progression dans le journal chaque minute. Validation en arrière-plan n'affirme plus que tous les blocs sont validés sur un nœud qui n'a jamais chargé d'instantané : elle indique qu'aucun instantané n'est utilisé. Bitcoin Knots 29.5.1 ne change pas.",
  },
  migrations: {
    up: async () => {},
    down: async () => {},
  },
})
