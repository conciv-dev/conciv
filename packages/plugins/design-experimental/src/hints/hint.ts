import {z} from 'zod'
import {EscapeSchema, PaintedBySchema, SetupSchema} from './escape.js'
import {AlignSchema, BleedSchema, FillSchema, FlowSchema, GapSchema, PadSchema} from './flow.js'
import {MediaSchema, PlaceSchema} from './media.js'
import {ReflowSchema} from './reflow.js'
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
  PaintSchema,
  PaintedBySchema,
  SetupSchema,
  EscapeSchema,
])

export type Hint = z.infer<typeof HintSchema>

export const HINT_KINDS: readonly Hint['kind'][] = [
  'flow',
  'gap',
  'pad',
  'fill',
  'align',
  'bleed',
  'reflow',
  'place',
  'media',
  'type',
  'paint',
  'painted-by',
  'setup',
  'escape',
]
