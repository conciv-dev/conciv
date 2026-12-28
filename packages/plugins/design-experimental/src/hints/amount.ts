import {z} from 'zod'
import {DESIGN_RUNGS} from '../model/rung.js'

const RAW_LENGTH = /(^|[^a-z0-9.])(\d+(\.\d+)?|\.\d+)(e[+-]?\d+)?(px|pt|pc|in|cm|mm|q|rem|rlh)\b/i

const carriesNoRawLength = (named: {as: string}) => !RAW_LENGTH.test(named.as)

const writesNoRawLength = (written: {utility: string}) => !RAW_LENGTH.test(written.utility)

const BindingSchema = z.strictObject({
  rung: z.enum(DESIGN_RUNGS),
  name: z.string().trim().min(1),
})

export type Binding = z.infer<typeof BindingSchema>

const NamedTokenSchema = z
  .strictObject({
    token: z.string().trim().min(1),
    as: z.string().trim().min(1),
    binds: BindingSchema.optional(),
  })
  .refine(carriesNoRawLength, 'a token the project names carries no absolute length in its authored form')

const WrittenUtilitySchema = z
  .strictObject({utility: z.string().trim().min(1), binds: BindingSchema.optional()})
  .refine(writesNoRawLength, 'a utility the project writes carries no absolute length in its class name')

const ColourUtilitySchema = WrittenUtilitySchema.safeExtend({
  color: z.string().min(1),
})

const BoundNameSchema = z.strictObject({binds: BindingSchema})

export type BoundName = z.infer<typeof BoundNameSchema>

export const TokenSchema = z.union([NamedTokenSchema, WrittenUtilitySchema, ColourUtilitySchema, BoundNameSchema])

export type Token = z.infer<typeof TokenSchema>

export const namesOnlyWhatTheDesignBinds = (token: Token): token is BoundName =>
  !('utility' in token) && !('as' in token)

export const authoredAs = (token: Token): string => {
  if (namesOnlyWhatTheDesignBinds(token)) return token.binds.name
  return 'utility' in token ? token.utility : token.as
}

export const statesNoRawLength = (token: Token): boolean => !RAW_LENGTH.test(authoredAs(token))

export const RelationSchema = z.enum(['remaining', 'content', 'min-content', 'fit-content', 'equal', 'parent'])

export type Relation = z.infer<typeof RelationSchema>

export const AmountSchema = z.union([TokenSchema, RelationSchema])

export type Amount = z.infer<typeof AmountSchema>

const AbsentSchema = z.literal('none')

export type Absent = z.infer<typeof AbsentSchema>

const COUNTS_THE_FITTED_UNIT = /^(var\(--[a-z\d-]+\)|calc\(var\(--[a-z\d-]+\) \* \d+(\.\d+)?\))$/

const FittedSpacingSchema = z.strictObject({
  fitted: z
    .string()
    .regex(
      COUNTS_THE_FITTED_UNIT,
      'a multiple of the unit the design\u2019s own spacings fit, such as calc(var(--space) * 6)',
    ),
})

export type FittedSpacing = z.infer<typeof FittedSpacingSchema>

export const SpacedSchema = z.union([TokenSchema, RelationSchema, AbsentSchema, FittedSpacingSchema])

export type Spaced = z.infer<typeof SpacedSchema>

export const countsAFittedBase = (amount: Spaced): amount is FittedSpacing =>
  typeof amount !== 'string' && 'fitted' in amount

export const namesAToken = (amount: Spaced): amount is Token => typeof amount !== 'string' && !countsAFittedBase(amount)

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

export const ChSchema = z.string().regex(/^\d+(\.\d+)?ch$/, 'a measure in ch, such as 24ch')

export type Ch = z.infer<typeof ChSchema>

export const IconStepSchema = z.enum(['icon-xs', 'icon-sm', 'icon-md', 'icon-lg', 'icon-xl'])
