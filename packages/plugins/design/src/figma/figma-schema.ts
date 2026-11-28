import {Schema} from 'effect'

const Opt = Schema.optional

export const FigmaColor = Schema.Struct({r: Schema.Finite, g: Schema.Finite, b: Schema.Finite, a: Opt(Schema.Finite)})
export type FigmaColor = typeof FigmaColor.Type

export const FigmaPoint = Schema.Struct({x: Schema.Finite, y: Schema.Finite})
export type FigmaPoint = typeof FigmaPoint.Type

export const FigmaPaint = Schema.Struct({
  type: Schema.String,
  visible: Opt(Schema.Boolean),
  color: Opt(FigmaColor),
  opacity: Opt(Schema.Finite),
  imageRef: Opt(Schema.String),
  blendMode: Opt(Schema.String),
  scaleMode: Opt(Schema.String),
  scalingFactor: Opt(Schema.Finite),
  filters: Opt(Schema.Record(Schema.String, Schema.Finite)),
  gradientStops: Opt(Schema.Array(Schema.Struct({color: FigmaColor, position: Schema.Finite}))),
  gradientHandlePositions: Opt(Schema.Array(FigmaPoint)),
})
export type FigmaPaint = typeof FigmaPaint.Type

export const FigmaEffect = Schema.Struct({
  type: Schema.String,
  visible: Opt(Schema.Boolean),
  color: Opt(FigmaColor),
  offset: Opt(FigmaPoint),
  radius: Opt(Schema.Finite),
  spread: Opt(Schema.Finite),
})
export type FigmaEffect = typeof FigmaEffect.Type

export const FigmaBounds = Schema.Struct({
  x: Schema.Finite,
  y: Schema.Finite,
  width: Schema.Finite,
  height: Schema.Finite,
})
export type FigmaBounds = typeof FigmaBounds.Type

const Alias = Schema.Struct({id: Schema.String})

export const FigmaStyle = Schema.Struct({
  fontSize: Opt(Schema.Finite),
  fontFamily: Opt(Schema.String),
  fontWeight: Opt(Schema.Finite),
  fontStyle: Opt(Schema.String),
  lineHeightPx: Opt(Schema.Finite),
  lineHeightUnit: Opt(Schema.String),
  leadingTrim: Opt(Schema.String),
  letterSpacing: Opt(Schema.Finite),
  textAlignHorizontal: Opt(Schema.String),
  textCase: Opt(Schema.String),
  textDecoration: Opt(Schema.String),
})
export type FigmaStyle = typeof FigmaStyle.Type

const FigmaNodeFields = {
  id: Schema.String,
  name: Schema.String,
  type: Schema.String,
  visible: Opt(Schema.Boolean),
  absoluteBoundingBox: Opt(Schema.NullOr(FigmaBounds)),
  characters: Opt(Schema.String),
  style: Opt(FigmaStyle),
  fills: Opt(Schema.Array(FigmaPaint)),
  strokes: Opt(Schema.Array(FigmaPaint)),
  effects: Opt(Schema.Array(FigmaEffect)),
  strokeWeight: Opt(Schema.Finite),
  strokeAlign: Opt(Schema.String),
  individualStrokeWeights: Opt(
    Schema.Struct({top: Schema.Finite, right: Schema.Finite, bottom: Schema.Finite, left: Schema.Finite}),
  ),
  cornerRadius: Opt(Schema.Finite),
  rectangleCornerRadii: Opt(Schema.Array(Schema.Finite)),
  layoutMode: Opt(Schema.String),
  layoutWrap: Opt(Schema.String),
  itemSpacing: Opt(Schema.Finite),
  paddingTop: Opt(Schema.Finite),
  paddingRight: Opt(Schema.Finite),
  paddingBottom: Opt(Schema.Finite),
  paddingLeft: Opt(Schema.Finite),
  counterAxisAlignItems: Opt(Schema.String),
  primaryAxisAlignItems: Opt(Schema.String),
  primaryAxisSizingMode: Opt(Schema.String),
  counterAxisSizingMode: Opt(Schema.String),
  layoutAlign: Opt(Schema.String),
  constraints: Opt(Schema.Struct({horizontal: Opt(Schema.String), vertical: Opt(Schema.String)})),
  clipsContent: Opt(Schema.Boolean),
  rotation: Opt(Schema.Finite),
  opacity: Opt(Schema.Finite),
  minWidth: Opt(Schema.NullOr(Schema.Finite)),
  maxWidth: Opt(Schema.NullOr(Schema.Finite)),
  layoutPositioning: Opt(Schema.String),
  layoutSizingHorizontal: Opt(Schema.String),
  layoutSizingVertical: Opt(Schema.String),
  layoutGrow: Opt(Schema.Finite),
  componentId: Opt(Schema.String),
  componentProperties: Opt(
    Schema.Record(
      Schema.String,
      Schema.Struct({type: Schema.String, value: Schema.Union([Schema.String, Schema.Boolean, Schema.Finite])}),
    ),
  ),
  boundVariables: Opt(Schema.Record(Schema.String, Schema.Union([Alias, Schema.Array(Alias)]))),
}

export interface FigmaNode extends Schema.Struct.Type<typeof FigmaNodeFields> {
  readonly children?: ReadonlyArray<FigmaNode> | undefined
}

interface FigmaNodeEncoded extends Schema.Struct.Encoded<typeof FigmaNodeFields> {
  readonly children?: ReadonlyArray<FigmaNodeEncoded> | undefined
}

export const FigmaNode = Schema.Struct({
  ...FigmaNodeFields,
  children: Opt(Schema.Array(Schema.suspend((): Schema.Codec<FigmaNode, FigmaNodeEncoded> => FigmaNode))),
})

const FigmaComponent = Schema.Struct({name: Schema.String, componentSetId: Opt(Schema.String)})

export const FigmaNodesEntry = Schema.Struct({
  document: FigmaNode,
  components: Opt(Schema.Record(Schema.String, FigmaComponent)),
  componentSets: Opt(Schema.Record(Schema.String, Schema.Struct({name: Schema.String}))),
})
export type FigmaNodesEntry = typeof FigmaNodesEntry.Type

export const FigmaNodesDocument = Schema.Struct({
  nodes: Schema.Record(Schema.String, Schema.NullOr(FigmaNodesEntry)),
  version: Opt(Schema.String),
  lastModified: Opt(Schema.String),
})
export type FigmaNodesDocument = typeof FigmaNodesDocument.Type

export const FigmaImages = Schema.Struct({images: Schema.Record(Schema.String, Schema.NullOr(Schema.String))})
export type FigmaImages = typeof FigmaImages.Type

export const FigmaImageFills = Schema.Struct({
  meta: Schema.Struct({images: Schema.Record(Schema.String, Schema.String)}),
})
export type FigmaImageFills = typeof FigmaImageFills.Type

export const FigmaVariables = Schema.Struct({
  meta: Schema.Struct({variables: Schema.Record(Schema.String, Schema.Struct({name: Schema.String}))}),
})
export type FigmaVariables = typeof FigmaVariables.Type

export const FigmaFailure = Schema.Struct({
  status: Opt(Schema.Finite),
  err: Opt(Schema.String),
  message: Opt(Schema.String),
})
export type FigmaFailure = typeof FigmaFailure.Type
