import {z} from 'zod'
import {ControlSchema} from './control.js'
import {EffectSchema} from './effect.js'
import {EscapeSchema} from './escape.js'
import {AlignSchema, BleedSchema, FillSchema, FlowSchema, GapSchema, PadSchema} from './flow.js'
import {GrowthSchema} from './growth.js'
import {MediaSchema} from './media.js'
import {ReachSchema, SquareSchema} from './reach.js'
import {PaintedBySchema} from './painted-by.js'
import {RadiusSchema} from './radius.js'
import {ReflowSchema} from './reflow.js'
import {SetupSchema} from './setup.js'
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
