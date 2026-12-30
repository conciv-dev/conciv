import {z} from 'zod'
import {TextSchema} from './text.js'
import {MediaSchema} from './media.js'
import {SetupSchema} from './setup.js'
import {EffectSchema} from './effect.js'
import {EscapeSchema} from './escape.js'
import {GrowthSchema} from './growth.js'
import {RadiusSchema} from './radius.js'
import {ReflowSchema} from './reflow.js'
import {StrokeSchema} from './stroke.js'
import {ControlSchema} from './control.js'
import {PaintedBySchema} from './painted-by.js'
import {PaintSchema, TypeSchema} from './type.js'
import {ReachSchema, SquareSchema} from './reach.js'
import {AlignSchema, BleedSchema, FillSchema, FlowSchema, GapSchema, PadSchema} from './flow.js'

export const HintSchema = z.discriminatedUnion('kind', [
  FlowSchema,
  GapSchema,
  PadSchema,
  FillSchema,
  AlignSchema,
  BleedSchema,
  ReflowSchema,
  MediaSchema,
  TypeSchema,
  TextSchema,
  PaintSchema,
  StrokeSchema,
  RadiusSchema,
  ReachSchema,
  SquareSchema,
  GrowthSchema,
  EffectSchema,
  ControlSchema,
  PaintedBySchema,
  SetupSchema,
  EscapeSchema,
])

export type Hint = z.infer<typeof HintSchema>

export const HINT_KINDS: readonly Hint['kind'][] = HintSchema.options.map((option) => option.shape.kind.value)

export const HintKindSchema = z.enum(HINT_KINDS)

const carriedInto = <Kind extends Hint['kind'], Field extends keyof Extract<Hint, {kind: Kind}> & string>(
  kind: Kind,
  field: Field,
  stated: Extract<Hint, {kind: Kind}>[Field],
) => ({kind, field, stated})

export const FIELDS_A_STORED_HINT_MAY_PREDATE = [
  carriedInto('type', 'slant', null),
  carriedInto('growth', 'discriminates', true),
  carriedInto('reach', 'discriminates', true),
  carriedInto('text', 'otherwise', []),
]

const carriedWithout = <Kind extends Hint['kind']>(kind: Kind, field: string) => ({kind, field})

export const FIELDS_A_STORED_HINT_MAY_STILL_CARRY = [
  carriedWithout('growth', 'why'),
  carriedWithout('reach', 'why'),
  carriedWithout('square', 'why'),
  carriedWithout('reflow', 'why'),
  carriedWithout('bleed', 'why'),
  carriedWithout('bleed', 'edge'),
  carriedWithout('escape', 'why'),
]

const filledWhereTheStoredHintPredatesTheField = (kind: string) =>
  Object.fromEntries(
    FIELDS_A_STORED_HINT_MAY_PREDATE.filter((added) => added.kind === kind).map((added) => [added.field, added.stated]),
  )

const readFieldsOfKind = (kind: string): readonly string[] | null => {
  const option = HintSchema.options.find((one) => one.shape.kind.value === kind)
  return option === undefined ? null : Object.keys(option.shape)
}

const withoutWhatTheKindNoLongerReads = (kind: string, stored: Readonly<Record<string, unknown>>) => {
  const fields = readFieldsOfKind(kind)
  if (fields === null) return stored
  return Object.fromEntries(Object.entries(stored).filter(([field]) => fields.includes(field)))
}

const isBody = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const carriedForward = (stored: unknown): Hint | null => {
  if (!isBody(stored) || typeof stored.kind !== 'string') return null
  const read = HintSchema.safeParse({
    ...filledWhereTheStoredHintPredatesTheField(stored.kind),
    ...withoutWhatTheKindNoLongerReads(stored.kind, stored),
  })
  return read.success ? read.data : null
}
