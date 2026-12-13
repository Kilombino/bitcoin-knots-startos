import { bitcoinConfFile } from '../../fileModels/bitcoin.conf'

type AnySpec = {
  spec: Record<
    string,
    { validator: { safeParse(v: unknown): { success: boolean } } }
  >
}

/**
 * The form's pre-fill: bitcoin.conf as read, with every field the conf leaves
 * unset that the spec accepts as null (tri-states, optional numbers) given
 * as null. The web form treats a missing value as null on its own, but
 * `start-cli package action get-input` returns the object without those keys
 * and `run` then rejects it ("expected boolean, received undefined").
 */
// `spec` is private in the SDK's types, but it is the field map the form is
// built from.
export const prefillFor = (inputSpec: object) => async () => {
  const { spec } = inputSpec as unknown as AnySpec
  const conf = await bitcoinConfFile.read().once()
  if (!conf) return conf
  const out: Record<string, unknown> = { ...conf }
  for (const [k, value] of Object.entries(spec))
    if (out[k] === undefined && value.validator.safeParse(null).success)
      out[k] = null
  return out as typeof conf
}
