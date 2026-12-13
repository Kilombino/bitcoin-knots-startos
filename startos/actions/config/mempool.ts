import { bitcoinConfFile, fullConfigSpec } from '../../fileModels/bitcoin.conf'
import { sdk } from '../../sdk'
import { prefillFor } from './prefill'
import { i18n } from '../../i18n'

const mempoolSpec = fullConfigSpec.filter({
  persistmempool: true,
  maxmempool: true,
  mempoolexpiry: true,
  mempoolfullrbf: true,
  permitbaremultisig: true,
  datacarrier: true,
  datacarriersize: true,
  permitbaredatacarrier: true,
  rejectparasites: true,
  rejecttokens: true,
  rejectdeadbranches: true,
  rejectbpub: true,
  mempoolreplacement: true,
  mempooltruc: true,
  permitbareanchor: true,
  permitephemeral: true,
  minrelaytxfee: true,
  bytespersigop: true,
  bytespersigopstrict: true,
  maxtxlegacysigops: true,
  limitancestorcount: true,
  limitancestorsize: true,
  limitdescendantcount: true,
  limitdescendantsize: true,
  permitbarepubkey: true,
  maxscriptsize: true,
  datacarriercost: true,
  acceptnonstddatacarrier: true,
  dustrelayfee: true,
  acceptunknownwitness: true,
  minrelaycoinblocks: true,
  minrelaymaturity: true,
  blocksonly: true,
})

export const mempoolConfig = sdk.Action.withInput(
  // id
  'mempool-config',

  // metadata
  async ({ effects }) => ({
    name: i18n('Mempool Settings'),
    description: i18n('Edit the Mempool settings in bitcoin.conf'),
    warning: null,
    allowedStatuses: 'any',
    group: i18n('Configuration'),
    visibility: 'enabled',
  }),

  // form input specification
  mempoolSpec,

  // optionally pre-fill the input form
  prefillFor(mempoolSpec),

  // the execution function
  async ({ effects, input }) => bitcoinConfFile.merge(effects, input),
)
