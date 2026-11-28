import {Schema} from 'effect'

const Opt = Schema.optional

export const Box = Schema.Struct({x: Schema.Finite, y: Schema.Finite, w: Schema.Finite, h: Schema.Finite})
export type Box = typeof Box.Type

export const Stop = Schema.Struct({color: Schema.String, opacity: Schema.Finite, at: Schema.Finite})
export type Stop = typeof Stop.Type

export const Fill = Schema.Struct({
  type: Schema.String,
  color: Opt(Schema.String),
  opacity: Opt(Schema.Finite),
  stops: Opt(Schema.Array(Stop)),
})
export type Fill = typeof Fill.Type

export const Layer = Schema.Struct({
  type: Schema.String,
  blend: Schema.String,
  opacity: Schema.Finite,
  ref: Opt(Schema.String),
  scale: Opt(Schema.String),
  scalingFactor: Opt(Schema.Finite),
  filters: Opt(Schema.Record(Schema.String, Schema.Finite)),
  color: Opt(Schema.String),
  stops: Opt(Schema.Array(Stop)),
  handles: Opt(Schema.Array(Schema.Struct({x: Schema.Finite, y: Schema.Finite}))),
})
export type Layer = typeof Layer.Type

export const Effect = Schema.Struct({
  type: Schema.Literals(['drop-shadow', 'inner-shadow', 'layer-blur', 'background-blur']),
  blur: Schema.Finite,
  color: Opt(Schema.String),
  opacity: Opt(Schema.Finite),
  x: Opt(Schema.Finite),
  y: Opt(Schema.Finite),
  spread: Opt(Schema.Finite),
})
export type Effect = typeof Effect.Type

export const LineHeight = Schema.Struct({unit: Schema.String, value: Schema.Finite})
export type LineHeight = typeof LineHeight.Type

export const Font = Schema.Struct({
  family: Opt(Schema.String),
  size: Opt(Schema.Finite),
  weight: Schema.Finite,
  style: Opt(Schema.String),
  lineHeight: Opt(LineHeight),
  trim: Opt(Schema.String),
  letterSpacing: Opt(LineHeight),
  align: Opt(Schema.String),
  case: Opt(Schema.String),
  decoration: Opt(Schema.String),
})
export type Font = typeof Font.Type

export const AutoLayout = Schema.Struct({
  mode: Schema.String,
  gap: Schema.Finite,
  pad: Schema.Tuple([Schema.Finite, Schema.Finite, Schema.Finite, Schema.Finite]),
  wrap: Schema.String,
  primaryAlign: Schema.String,
  counterAlign: Schema.String,
  primarySizing: Opt(Schema.String),
  counterSizing: Opt(Schema.String),
})
export type AutoLayout = typeof AutoLayout.Type

export const Sides = Schema.Struct({
  top: Schema.Finite,
  right: Schema.Finite,
  bottom: Schema.Finite,
  left: Schema.Finite,
})
export type Sides = typeof Sides.Type

export const Tokens = Schema.Struct({
  fill: Opt(Schema.String),
  stroke: Opt(Schema.String),
  radius: Opt(Schema.String),
  font: Opt(Schema.String),
  gap: Opt(Schema.String),
  padding: Opt(Schema.String),
})
export type Tokens = typeof Tokens.Type

export const Facts = Schema.Struct({
  fills: Opt(Schema.Array(Fill)),
  strokes: Opt(Schema.Array(Fill)),
  strokeWeight: Opt(Schema.Finite),
  strokeAlign: Opt(Schema.String),
  individualStrokeWeights: Opt(Sides),
  radius: Opt(Schema.Union([Schema.Finite, Schema.Array(Schema.Finite)])),
  text: Opt(Schema.String),
  font: Opt(Font),
  layout: Opt(AutoLayout),
  sizing: Opt(Schema.Struct({h: Opt(Schema.String), v: Opt(Schema.String)})),
  limits: Opt(Schema.Struct({minW: Schema.NullOr(Schema.Finite), maxW: Schema.NullOr(Schema.Finite)})),
  layoutAlign: Opt(Schema.String),
  constraints: Opt(Schema.Struct({horizontal: Opt(Schema.String), vertical: Opt(Schema.String)})),
  clips: Opt(Schema.Boolean),
  grow: Opt(Schema.Finite),
  rotation: Opt(Schema.Finite),
  opacity: Opt(Schema.Finite),
  effects: Opt(Schema.Array(Effect)),
  image: Opt(Schema.Boolean),
  crop: Opt(Schema.Boolean),
  stack: Opt(Schema.Array(Layer)),
  tokens: Opt(Tokens),
  asset: Opt(Schema.String),
  assetLayers: Opt(Schema.Array(Layer)),
  gapWords: Opt(Schema.String),
  componentProperties: Opt(
    Schema.Record(
      Schema.String,
      Schema.Struct({type: Schema.String, value: Schema.Union([Schema.String, Schema.Boolean, Schema.Finite])}),
    ),
  ),
})
export type Facts = typeof Facts.Type

export const FigmaFacts = Schema.Struct({
  type: Schema.String,
  name: Schema.String,
  absolute: Schema.Boolean,
  mode: Schema.NullOr(Schema.String),
  box: Box,
  fields: Facts,
  component: Opt(Schema.String),
})
export type FigmaFacts = typeof FigmaFacts.Type

export const Direction = Schema.Literals(['row', 'column', 'grid', 'stack'])
export type Direction = typeof Direction.Type

export const Align = Schema.Literals(['start', 'center', 'end', 'stretch'])
export type Align = typeof Align.Type

export const ChildSize = Schema.Literals(['fill', 'fit', 'fixed', 'hug'])
export type ChildSize = typeof ChildSize.Type

export const Gap = Schema.Struct({px: Schema.Finite, uniform: Schema.Boolean})
export type Gap = typeof Gap.Type

export const Run = Schema.Struct({
  direction: Schema.Literal('row'),
  children: Schema.Array(Schema.String),
  gap: Gap,
  align: Align,
  wrap: Schema.Boolean,
})
export type Run = typeof Run.Type

export const NodeLayout = Schema.Struct({
  direction: Opt(Direction),
  gap: Opt(Gap),
  align: Opt(Align),
  wrap: Opt(Schema.Boolean),
  padding: Opt(Sides),
  runs: Opt(Schema.Array(Run)),
  size: Opt(ChildSize),
  index: Opt(Schema.Int),
})
export type NodeLayout = typeof NodeLayout.Type

export const GateFacts = Schema.Struct({
  kind: Schema.String,
  leaf: Schema.Boolean,
  parent: Schema.NullOr(Schema.String),
  direction: Opt(Schema.Literals(['row', 'column'])),
})
export type GateFacts = typeof GateFacts.Type

export const ReflowKind = Schema.Literals(['stack', 'wrap', 'scroll'])
export type ReflowKind = typeof ReflowKind.Type

export const ReflowTag = Schema.Struct({
  kind: ReflowKind,
  minChildWidth: Opt(Schema.Finite),
  breakpoint: Opt(Schema.Finite),
})
export type ReflowTag = typeof ReflowTag.Type

export const Role = Schema.Literals(['placeholder', 'data', 'unknown'])
export type Role = typeof Role.Type

export const Typography = Schema.Struct({
  size: Schema.Finite,
  lineHeight: Schema.Finite,
  weight: Schema.Finite,
  family: Schema.NullOr(Schema.String),
})
export type Typography = typeof Typography.Type

export const Axis = Schema.Literals(['vertical', 'horizontal'])
export type Axis = typeof Axis.Type

export const Paint = Schema.Struct({
  background: Schema.String,
  gradient: Opt(Schema.Struct({axis: Axis, from: Schema.String, to: Schema.String})),
})
export type Paint = typeof Paint.Type

export const Border = Schema.Struct({color: Schema.String, width: Schema.Finite})
export type Border = typeof Border.Type

export const Kind = Schema.Union([
  Schema.Struct({
    type: Schema.Literal('text'),
    text: Schema.String,
    role: Opt(Role),
    typography: Opt(Typography),
  }),
  Schema.Struct({
    type: Schema.Literal('box'),
    paint: Opt(Paint),
    border: Schema.NullOr(Border),
    radius: Schema.Finite,
  }),
  Schema.Struct({type: Schema.Literal('image'), holds: Schema.Int}),
])
export type Kind = typeof Kind.Type

const DesignNodeFields = {
  id: Schema.String,
  box: Box,
  hash: Schema.String,
  kind: Kind,
  layout: Opt(NodeLayout),
  figma: Opt(FigmaFacts),
  gate: Opt(GateFacts),
  implied: Opt(Schema.Boolean),
  floating: Opt(Schema.Boolean),
  reflow: Opt(ReflowTag),
}

export interface DesignNode extends Schema.Struct.Type<typeof DesignNodeFields> {
  readonly children: ReadonlyArray<DesignNode>
}

interface DesignNodeEncoded extends Schema.Struct.Encoded<typeof DesignNodeFields> {
  readonly children: ReadonlyArray<DesignNodeEncoded>
}

export const DesignNode = Schema.Struct({
  ...DesignNodeFields,
  children: Schema.Array(Schema.suspend((): Schema.Codec<DesignNode, DesignNodeEncoded> => DesignNode)),
})

export const FigmaSource = Schema.Struct({
  fileKey: Schema.NullOr(Schema.String),
  nodeId: Schema.String,
  version: Schema.String,
  ref: Schema.String,
})
export type FigmaSource = typeof FigmaSource.Type

export const Design = Schema.Struct({
  id: Schema.String,
  source: FigmaSource,
  viewport: Schema.Struct({width: Schema.Finite, height: Schema.Finite}),
  scale: Schema.Finite,
  root: DesignNode,
  warnings: Schema.Array(Schema.String),
})
export type Design = typeof Design.Type
