import {z} from 'zod'
import {ControlSchema} from './control.js'
import {EffectSchema} from './effect.js'
import {EscapeSchema, PaintedBySchema, SetupSchema} from './escape.js'
import {AlignSchema, BleedSchema, FillSchema, FlowSchema, GapSchema, PadSchema} from './flow.js'
import {MediaSchema, PlaceSchema} from './media.js'
import {ReflowSchema} from './reflow.js'
import {StrokeSchema} from './stroke.js'
import {TextSchema} from './text.js'
import {PaintSchema, TypeSchema} from './type.js'

export const HintSchema = z.discriminatedUnion('kind', [
  FlowSchema,
  GapSchema,
  PadSchema,
  FillSchema,
  AlignSchema,
  BleedSchema,
  ReflowSchema,
  PlaceSchema,
  MediaSchema,
  TypeSchema,
  TextSchema,
  PaintSchema,
  StrokeSchema,
  EffectSchema,
  ControlSchema,
  PaintedBySchema,
  SetupSchema,
  EscapeSchema,
])

export type Hint = z.infer<typeof HintSchema>

export const HINT_KINDS: readonly Hint['kind'][] = HintSchema.options.map((option) => option.shape.kind.value)
