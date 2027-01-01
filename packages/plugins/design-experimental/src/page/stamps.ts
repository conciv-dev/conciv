import {z} from 'zod'

export const KEY_ATTRIBUTE = 'data-conciv-key'

export const SITE_ATTRIBUTE = 'data-conciv-site'

export const LIST_ATTRIBUTE = 'data-conciv-list'

export const FOM_ATTRIBUTE = 'data-conciv-fom'

export const KEY_STEP = '/'

export const KEY_WITHIN = '@'

export const KEY_REPEAT = '#'

export const listedOpening = (input: {readonly opening: string; readonly list: string | null}): string =>
  input.list === null ? input.opening : `${input.opening}${KEY_WITHIN}${input.list}`

const NOT_FOUND = -1

const ORDINAL = /#\d+$/u

export const toldApartByOrder = (instance: string): boolean =>
  instance.split(KEY_STEP).some((segment) => ORDINAL.test(segment))

const readRow = (segment: string): string | null => {
  const at = segment.indexOf(KEY_WITHIN)
  return at === NOT_FOUND ? null : segment.slice(at + KEY_WITHIN.length)
}

const rowAbove = (above: string): string | null => {
  const row =
    above
      .split(KEY_STEP)
      .map(readRow)
      .findLast((one) => one !== null) ?? null
  return row === null || row === '' || row.includes(KEY_REPEAT) ? null : row
}

export const readListedOpening = (input: {readonly instance: string; readonly opening: string}): string | null => {
  const alone = `${KEY_STEP}${input.opening}`
  if (input.instance.endsWith(alone)) {
    const row = rowAbove(input.instance.slice(0, -alone.length))
    return row === null ? input.opening : listedOpening({opening: input.opening, list: row})
  }
  const at = input.instance.lastIndexOf(`${alone}${KEY_WITHIN}`)
  if (at === NOT_FOUND) return null
  const listed = input.instance.slice(at + KEY_STEP.length)
  return listed.includes(KEY_REPEAT) ? null : listed
}

const SITE_POSITION = /^(?<file>.+):(?<line>\d+):(?<column>\d+)$/u

export type SitePosition = {readonly file: string; readonly line: number; readonly column: number}

export const readSitePosition = (site: string): SitePosition | null => {
  const found = SITE_POSITION.exec(site)?.groups
  if (found === undefined) return null
  const {file, line, column} = found
  if (file === undefined || line === undefined || column === undefined) return null
  return {file, line: Number(line), column: Number(column)}
}

export const STAMPS_OPERATION = 'design-experimental.stamps'

export const StampsInputSchema = z.strictObject({})

export type StampsInput = z.infer<typeof StampsInputSchema>

export const PageStampSchema = z.strictObject({
  node: z.string().min(1),
  key: z.string().min(1),
  site: z.string().min(1),
  list: z.string().min(1).nullable(),
  tag: z.string().min(1),
  parent: z.string().min(1).nullable(),
})

export type PageStamp = z.infer<typeof PageStampSchema>

export const PageClaimSchema = z.strictObject({node: z.string().min(1), fom: z.string().min(1)})

export type PageClaim = z.infer<typeof PageClaimSchema>

const StampingSchema = z.strictObject({stamps: z.array(PageStampSchema)})

export type Stamping = z.infer<typeof StampingSchema>
