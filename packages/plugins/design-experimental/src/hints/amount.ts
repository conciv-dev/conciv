import {z} from 'zod'

const RAW_LENGTH = /(^|[^a-z0-9.])(\d+(\.\d+)?|\.\d+)(e[+-]?\d+)?(px|pt|pc|in|cm|mm|q|rem|rlh)\b/i

const carriesNoRawLength = (token: {as: string}) => !RAW_LENGTH.test(token.as)

export const TokenSchema = z
  .strictObject({token: z.string().trim().min(1), as: z.string().trim().min(1)})
  .refine(carriesNoRawLength, 'an authored form carries no absolute length, bare or in a bracket')

export type Token = z.infer<typeof TokenSchema>

export const RelationSchema = z.enum(['remaining', 'content', 'min-content', 'fit-content', 'equal', 'parent'])

export type Relation = z.infer<typeof RelationSchema>

export const AmountSchema = z.union([TokenSchema, RelationSchema])

export type Amount = z.infer<typeof AmountSchema>

export const AbsentSchema = z.literal('none')

export type Absent = z.infer<typeof AbsentSchema>

export const SpacedSchema = z.union([TokenSchema, RelationSchema, AbsentSchema])

export type Spaced = z.infer<typeof SpacedSchema>

export const PercentSchema = z.string().regex(/^-?\d+(\.\d+)?%$/, 'a percentage, such as 40% or -12.5%')

export type Percent = z.infer<typeof PercentSchema>

const RATIO = /^(\d+(\.\d+)?) ?\/ ?(\d+(\.\d+)?)$/

const NO_PART = 0

const divides = (value: string) => {
  const read = RATIO.exec(value)
  return read !== null && Number(read[3]) > NO_PART
}

export const RatioSchema = z.string().refine(divides, 'a ratio with a denominator above zero, such as 3 / 2')

export type Ratio = z.infer<typeof RatioSchema>

export const EmSchema = z.string().regex(/^\d+(\.\d+)?em$/, 'a size in em, such as 2em')

export type Em = z.infer<typeof EmSchema>

export const ChSchema = z.string().regex(/^\d+(\.\d+)?ch$/, 'a measure in ch, such as 24ch')

export type Ch = z.infer<typeof ChSchema>

export const IconStepSchema = z.enum(['icon-xs', 'icon-sm', 'icon-md', 'icon-lg', 'icon-xl'])

export type IconStep = z.infer<typeof IconStepSchema>
