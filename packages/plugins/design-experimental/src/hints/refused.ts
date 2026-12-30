import {z} from 'zod'
import {SpacedSchema} from './amount.js'
import {TOKEN_ROLES} from '../model/roles.js'

const GROWTHS = ['fill', 'hug', 'fixed'] as const

export const GrowthWordSchema = z.enum(GROWTHS)

export type GrowthWord = z.infer<typeof GrowthWordSchema>

export const GROWTH_WORDS: readonly GrowthWord[] = GROWTHS

export const NearColourSchema = z.strictObject({
  token: z.string().trim().min(1),
  authored: z.string().trim().min(1),
  deltaE: z.number().nonnegative(),
})

export type NearColour = z.infer<typeof NearColourSchema>

const NearLengthSchema = z.strictObject({
  token: z.string().trim().min(1),
  px: z.number(),
  off: z.number().nonnegative(),
})

export type NearLength = z.infer<typeof NearLengthSchema>

const AlphaSchema = z.strictObject({design: z.number(), page: z.number().nullable()})

export type Alpha = z.infer<typeof AlphaSchema>

const UnreadSideSchema = z.enum(['design', 'page', 'both'])

export type UnreadSide = z.infer<typeof UnreadSideSchema>

const AnsweredSchema = SpacedSchema.nullable()

export const RefusedSchema = z.discriminatedUnion('reads', [
  z.strictObject({
    reads: z.literal('colour'),
    agreement: z.enum(['agrees', 'differs', 'unstated']),
    states: z.string().trim().min(1),
    renders: z.string().trim().min(1).nullable(),
    tolerance: z.number().positive(),
    bound: NearColourSchema.nullable(),
    rendered: NearColourSchema.nullable(),
    nearest: NearColourSchema.nullable(),
    tokens: z.number().int().nonnegative(),
    alpha: AlphaSchema.nullable(),
    unread: UnreadSideSchema.nullable(),
  }),
  z.strictObject({
    reads: z.literal('length'),
    px: z.number(),
    roles: z.array(z.enum(TOKEN_ROLES)).readonly(),
    named: z.array(z.string().trim().min(1)).readonly(),
    nearest: NearLengthSchema.nullable(),
    step: z.number().nonnegative().nullable(),
    base: z.number().positive().nullable(),
  }),
  z.strictObject({reads: z.literal('word'), said: z.string().trim().min(1)}),
  z.strictObject({reads: z.literal('spelled'), names: z.string().trim().min(1)}),
  z.strictObject({
    reads: z.literal('unit'),
    base: z.number().positive(),
    stated: z.number().int().nonnegative(),
    explained: z.number().int().nonnegative(),
    residuals: z.number().int().nonnegative(),
    counted: z.boolean(),
  }),
  z.strictObject({reads: z.literal('unanswered')}),
  z.strictObject({reads: z.literal('otherwise'), answers: SpacedSchema}),
  z.strictObject({reads: z.literal('unsized'), answers: AnsweredSchema}),
  z.strictObject({reads: z.literal('two-axes'), across: z.string().trim().min(1), along: z.string().trim().min(1)}),
  z.strictObject({
    reads: z.literal('padding'),
    axis: z.enum(['width', 'height']),
    answers: AnsweredSchema,
  }),
  z.strictObject({reads: z.literal('unreadable'), states: GrowthWordSchema, built: z.string().trim().min(1)}),
  z.strictObject({reads: z.literal('unread'), properties: z.array(z.string().trim().min(1)).min(1).readonly()}),
  z.strictObject({reads: z.literal('unmeasured'), answers: z.string().trim().min(1)}),
  z.strictObject({reads: z.literal('unstatable'), layer: z.string().trim().min(1)}),
  z.strictObject({reads: z.literal('other-layer'), layer: z.string().trim().min(1), painted: z.string().trim().min(1)}),
])

export type Refused = z.infer<typeof RefusedSchema>
