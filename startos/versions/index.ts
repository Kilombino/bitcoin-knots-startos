import { VersionGraph } from '@start9labs/start-sdk'
import { current } from './current'
import { v29_5_1_10 } from './v29.5.1.10'
import { v29_5_1_11 } from './v29.5.1.11'
import { v29_5_1_12 } from './v29.5.1.12'

export const versionGraph = VersionGraph.of({
  current,
  other: [v29_5_1_12, v29_5_1_11, v29_5_1_10],
})
