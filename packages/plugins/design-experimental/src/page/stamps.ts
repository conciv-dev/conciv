import {z} from 'zod'

export const KEY_ATTRIBUTE = 'data-conciv-key'

export const SITE_ATTRIBUTE = 'data-conciv-site'

export const LIST_ATTRIBUTE = 'data-conciv-list'

export const FOM_ATTRIBUTE = 'data-conciv-fom'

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
