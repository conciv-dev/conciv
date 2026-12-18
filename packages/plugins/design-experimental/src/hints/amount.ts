import {z} from 'zod'

export const TokenSchema = z.object({token: z.string().trim().min(1), as: z.string().trim().min(1)})

export type Token = z.infer<typeof TokenSchema>

export const RelationSchema = z.enum(['remaining', 'content', 'min-content', 'fit-content', 'equal', 'parent'])

export type Relation = z.infer<typeof RelationSchema>

export const AmountSchema = z.union([TokenSchema, RelationSchema])

export type Amount = z.infer<typeof AmountSchema>

export const PercentSchema = z.string().regex(/^-?\d+(\.\d+)?%$/, 'a percentage, such as 40% or -12.5%')

export type Percent = z.infer<typeof PercentSchema>

export const RatioSchema = z.string().regex(/^\d+(\.\d+)? ?\/ ?\d+(\.\d+)?$/, 'a ratio, such as 3 / 2')

export type Ratio = z.infer<typeof RatioSchema>

export const ChSchema = z.string().regex(/^\d+(\.\d+)?ch$/, 'a measure in ch, such as 24ch')

export type Ch = z.infer<typeof ChSchema>

export const IconStepSchema = z.enum(['icon-xs', 'icon-sm', 'icon-md', 'icon-lg', 'icon-xl'])

export type IconStep = z.infer<typeof IconStepSchema>
