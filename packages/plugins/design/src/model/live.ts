import {Schema} from 'effect'
import {Box} from './design.js'

const Opt = Schema.optional

export const MEASURE_OPERATION = 'design.measure'
export const SHOTS_OPERATION = 'design.shots'
export const PICTURES_OPERATION = 'design.pictures'
export const ROUTE_OPERATION = 'design.route'
export const MIRROR_ATTRIBUTE = 'data-conciv-mirror'

export const Side = Schema.Literals(['top', 'right', 'bottom', 'left'])
export type Side = typeof Side.Type

export const Sizing = Schema.Literals(['fixed', 'set', 'auto'])
export type Sizing = typeof Sizing.Type

export const Shadow = Schema.Struct({
  inset: Schema.Boolean,
  x: Schema.Finite,
  y: Schema.Finite,
  blur: Schema.Finite,
  spread: Schema.Finite,
  color: Schema.String,
})
export type Shadow = typeof Shadow.Type

export const LiveBorder = Schema.Struct({
  width: Schema.Finite,
  style: Schema.String,
  color: Schema.String,
  side: Side,
  sides: Schema.Array(Schema.Struct({side: Side, width: Schema.Finite})),
})
export type LiveBorder = typeof LiveBorder.Type

export const LiveStyles = Schema.Struct({
  background: Schema.String,
  color: Schema.String,
  fontSize: Schema.Finite,
  lineHeight: Schema.NullOr(Schema.Finite),
  fontWeight: Schema.Finite,
  fontFamily: Schema.String,
  textAlign: Schema.String,
  radius: Schema.Finite,
  position: Schema.String,
  display: Schema.String,
  flexDirection: Schema.String,
  overflowX: Schema.String,
  sizing: Schema.Struct({width: Sizing, height: Sizing}),
  border: LiveBorder,
  gradient: Schema.NullOr(Schema.Struct({from: Schema.String, to: Schema.String})),
  shadows: Schema.Array(Shadow),
  blur: Schema.Struct({layer: Schema.Finite, background: Schema.Finite}),
  opacity: Schema.Finite,
  image: Schema.String,
  media: Schema.Record(Schema.String, Schema.String),
})
export type LiveStyles = typeof LiveStyles.Type

export const Glyph = Schema.Struct({text: Schema.String, boxes: Schema.Array(Box)})
export type Glyph = typeof Glyph.Type

const LiveFields = {
  source: Schema.NullOr(Schema.String),
  site: Schema.NullOr(Schema.String),
  key: Schema.NullOr(Schema.String),
  instance: Schema.NullOr(Schema.String),
  tag: Schema.String,
  text: Schema.String,
  hints: Schema.Array(Schema.String),
  path: Schema.String,
  role: Schema.NullOr(Schema.String),
  placeholder: Schema.NullOr(Schema.String),
  drawn: Schema.Boolean,
  box: Box,
  bounds: Box,
  scrolls: Schema.Boolean,
  textBox: Schema.NullOr(Box),
  glyphs: Schema.Array(Glyph),
  columns: Schema.NullOr(Schema.Int),
  styles: LiveStyles,
}

export type Live = Schema.Struct.Type<typeof LiveFields> & {readonly children: ReadonlyArray<Live>}

type LiveEncoded = Schema.Struct.Encoded<typeof LiveFields> & {readonly children: ReadonlyArray<LiveEncoded>}

export const Live = Schema.Struct({
  ...LiveFields,
  children: Schema.Array(Schema.suspend((): Schema.Codec<Live, LiveEncoded> => Live)),
})

export const Thrown = Schema.Struct({
  message: Schema.String,
  frames: Schema.Array(
    Schema.Struct({file: Schema.String, line: Schema.Int, column: Schema.Int, name: Schema.NullOr(Schema.String)}),
  ),
  ago: Schema.Finite,
})
export type Thrown = typeof Thrown.Type

export const Measured = Schema.Struct({
  width: Schema.Finite,
  height: Schema.Finite,
  route: Schema.String,
  root: Live,
  image: Schema.String,
  overflowX: Schema.Boolean,
  scrollHeight: Schema.Finite,
  queries: Schema.Array(Schema.Finite),
  sheets: Schema.String,
  scheme: Schema.Literals(['light', 'dark']),
  masks: Schema.Array(Box),
  pageError: Schema.NullOr(Schema.String),
  fontsLoading: Schema.NullOr(Schema.Finite),
  thrown: Schema.NullOr(Thrown),
  blank: Schema.Boolean,
})
export type Measured = typeof Measured.Type

export const PagePath = Schema.String.check(Schema.isPattern(/^\/(?!\/)/u)).annotate({
  description: 'a path on the page origin: starts with one /, no scheme or host',
})

export const MeasureInput = Schema.Struct({
  route: PagePath,
  width: Schema.Finite,
  height: Schema.Finite,
  fresh: Schema.Boolean,
})
export type MeasureInput = typeof MeasureInput.Type

export const ShotsInput = Schema.Struct({
  route: PagePath,
  width: Schema.Finite,
  height: Schema.Finite,
  nodes: Schema.Array(
    Schema.Struct({
      selector: Schema.String,
      width: Schema.Finite,
      height: Schema.Finite,
      scale: Schema.Finite,
      reference: Opt(Schema.String),
    }),
  ),
})
export type ShotsInput = typeof ShotsInput.Type

export const NodeShot = Schema.Struct({
  shot: Schema.NullOr(
    Schema.Struct({
      image: Schema.String,
      reference: Schema.NullOr(Schema.String),
      width: Schema.Finite,
      height: Schema.Finite,
    }),
  ),
  error: Schema.NullOr(Schema.String),
})
export type NodeShot = typeof NodeShot.Type

export const ShotsOutput = Schema.Struct({shots: Schema.Array(NodeShot)})
export type ShotsOutput = typeof ShotsOutput.Type

export const PicturesInput = Schema.Struct({
  pictures: Schema.Array(Schema.Struct({url: Schema.String, width: Schema.Int, height: Schema.Int})),
})
export type PicturesInput = typeof PicturesInput.Type

export const PicturesOutput = Schema.Struct({
  pictures: Schema.Array(Schema.Struct({image: Schema.NullOr(Schema.String), error: Schema.NullOr(Schema.String)})),
})
export type PicturesOutput = typeof PicturesOutput.Type

export const RouteOutput = Schema.Struct({route: PagePath})
export type RouteOutput = typeof RouteOutput.Type
