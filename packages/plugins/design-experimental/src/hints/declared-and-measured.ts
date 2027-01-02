import type {Arrangement} from './reflow.js'
import type {Stated} from '../model/stated.js'
import {hasArea} from '../pairing/placement.js'
import {readLengthPx} from '../model/length.js'
import {FONT_SIZE} from '../model/typography.js'
import {readLab, statesTransparent} from '../model/paint.js'
import {MEASURED_TOLERANCES} from '../pairing/tolerances.js'
import type {AutoLayout, CssomNode, DomNode, FomNode} from '../model/nodes.js'
import {
  type Axis,
  type Box,
  type Corner,
  type Corners,
  INSET_SIDES,
  type Insets,
  type InsetSide,
  readCornersBy,
  statesACorner,
} from '../model/geometry.js'

const {lengthPx} = MEASURED_TOLERANCES

const NOTHING = 0

const ONCE = 1

const EDGES = 2

const WHITESPACE = /\s+/u

export type Span = {readonly start: number; readonly size: number}

export const along = (box: Box, axis: Axis): Span =>
  axis === 'row' ? {start: box.x, size: box.w} : {start: box.y, size: box.h}

export const readInsets = (outer: Box, inner: Box): Insets => ({
  top: inner.y - outer.y,
  right: outer.x + outer.w - (inner.x + inner.w),
  bottom: outer.y + outer.h - (inner.y + inner.h),
  left: inner.x - outer.x,
})

const SCROLLS: readonly string[] = ['scroll', 'auto']

const scrollsSideways = (style: CssomNode | null): boolean => {
  const held = style?.properties
  if (held === undefined) return false
  const [sideways] = (held['overflow-x'] ?? held['overflow'] ?? '').trim().split(WHITESPACE)
  return sideways !== undefined && SCROLLS.includes(sideways)
}

const readLines = (boxes: readonly Box[]): number => {
  const tops = boxes.map((box) => box.y).toSorted((left, right) => left - right)
  return tops.reduce((held, top, at) => {
    const above = tops[at - 1]
    return above === undefined || top - above > lengthPx ? held + ONCE : held
  }, NOTHING)
}

export const childrenWithArea = (dom: DomNode): readonly DomNode[] => dom.children.filter(hasArea)

export const readArrangement = (input: {
  readonly dom: DomNode
  readonly style: CssomNode | null
}): Arrangement | null => {
  if (scrollsSideways(input.style)) return 'scroll'
  const boxes = childrenWithArea(input.dom).map((child) => child.box)
  if (boxes.length < EDGES) return null
  const lines = readLines(boxes)
  if (lines === boxes.length) return 'column'
  return lines === ONCE ? 'row' : 'wrap'
}

export const GAP_OF_AXIS: Readonly<Record<Axis, string>> = {row: 'column-gap', column: 'row-gap'}

const BOTH_AXES: readonly Axis[] = ['row', 'column']

const axesTheLayoutSpans = (layout: AutoLayout): readonly Axis[] => (layout.wrap ? BOTH_AXES : [layout.axis])

const readDeclaredGap = (input: {readonly style: CssomNode | null; readonly axis: Axis}): number | null => {
  const value = input.style?.properties[GAP_OF_AXIS[input.axis]]
  return value === undefined ? null : readLengthPx(value)
}

const readSmallestGap = (sides: readonly Span[]): number | null => {
  const ordered = sides.toSorted((left, right) => left.start - right.start)
  const gaps = ordered.flatMap((side, at) => {
    const previous = ordered[at - 1]
    return previous === undefined ? [] : [side.start - (previous.start + previous.size)]
  })
  const apart = gaps.filter((gap) => gap >= -lengthPx)
  return apart.length === 0 ? null : Math.min(...apart)
}

const laidOutGap = (node: {readonly children: readonly {readonly box: Box}[]}, axis: Axis): number | null =>
  readSmallestGap(node.children.map((child) => along(child.box, axis)))

export type GapSides = {readonly design: number; readonly page: number; readonly axis: Axis}

const apartBy = (sides: GapSides): number => Math.abs(sides.design - sides.page)

type GapReading = {
  readonly node: FomNode
  readonly dom: DomNode
  readonly style: CssomNode | null
  readonly axis: Axis
}

export const readGapLength = (input: GapReading): Stated['size'] => {
  const {node, dom, axis} = input
  const layout = node.autoLayout
  const stated = layout?.axis === axis ? layout.gap : null
  const declared = stated === null ? null : readDeclaredGap(input)
  const distributed = layout?.justify === 'between' || layout?.justify === 'around'
  const design = stated === null || distributed ? laidOutGap(node, axis) : stated
  const inert = layout?.justify === 'between' && stated !== null && design !== null && stated > design + lengthPx
  if (stated !== null && declared !== null && !inert) return {design: stated, page: declared, read: 'declared'}
  if (design === null) return null
  const page = laidOutGap(dom, axis)
  return page === null ? null : {design, page, read: 'measured'}
}

export const readGapSides = (input: GapReading): GapSides | null => {
  const layout = input.node.autoLayout
  const axes = layout === null ? [input.axis] : axesTheLayoutSpans(layout)
  const read = axes.flatMap((axis): readonly GapSides[] => {
    const sides = readGapLength({...input, axis})
    return sides === null ? [] : [{design: sides.design, page: sides.page, axis}]
  })
  const [first, ...rest] = read
  if (first === undefined) return null
  return rest.reduce((held, sides) => (apartBy(sides) > apartBy(held) ? sides : held), first)
}

export const readTypeSize = (style: CssomNode | null): number | null => {
  const value = style?.properties[FONT_SIZE]
  return value === undefined ? null : readLengthPx(value)
}

export const BORDER_RADIUS = 'border-radius'

export const cornerProperty = (corner: Corner): string => `border-${corner}-radius`

const ELLIPTICAL = '/'

const readShorthandCorners = (value: string): Corners | null => {
  if (value.includes(ELLIPTICAL)) return null
  const parts = value.trim().split(WHITESPACE)
  const lengths = parts.flatMap((part) => {
    const px = readLengthPx(part)
    return px === null ? [] : [px]
  })
  if (lengths.length !== parts.length) return null
  const [first, second, third, fourth] = lengths
  if (first === undefined) return null
  return {
    'top-left': first,
    'top-right': second ?? first,
    'bottom-right': third ?? first,
    'bottom-left': fourth ?? second ?? first,
  }
}

export const readPageCorners = (style: CssomNode | null): Corners | null => {
  if (style === null) return null
  const shorthand = style.properties[BORDER_RADIUS]
  const every = shorthand === undefined ? null : readShorthandCorners(shorthand)
  const read = readCornersBy((corner) => {
    const own = style.properties[cornerProperty(corner)]
    const px = own === undefined ? null : readLengthPx(own)
    return px ?? every?.[corner] ?? null
  })
  return statesACorner(read) ? read : null
}

const SHADOW_LENGTHS = /(-?\d+(?:\.\d+)?)px/gu

const SHADOW_COLOUR = /(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([^)]*\)|#[0-9a-fA-F]{3,8}/u

export const SHADOW_PARTS = 3

export type PageShadow = {readonly lengths: readonly number[]; readonly colour: string | null; readonly inset: boolean}

export const NOTHING_CAST: PageShadow = {lengths: [], colour: null, inset: false}

const SHADOW_LAYERS = /(?:[^(,]|\([^)]*\))+/gu

const PAINTED_INSIDE = /(?:^|\s)inset(?:\s|$)/u

const paintsAnything = (layer: string): boolean => {
  const colour = SHADOW_COLOUR.exec(layer)?.[0]
  if (colour === undefined) return true
  return readLab(colour) !== null || !statesTransparent(colour)
}

export const castShadow = (value: string): PageShadow | null => {
  const layers = value.match(SHADOW_LAYERS)
  if (layers === null) return null
  const painted = layers.find(paintsAnything)
  if (painted === undefined) return NOTHING_CAST
  const lengths = [...painted.matchAll(SHADOW_LENGTHS)].map((found) => Number(found[1]))
  if (lengths.length < SHADOW_PARTS) return null
  return {
    lengths,
    colour: SHADOW_COLOUR.exec(painted)?.[0] ?? null,
    inset: PAINTED_INSIDE.test(painted),
  }
}

type InsetEdge = {
  readonly width: number
  readonly colour: string
  readonly remaining: string
  readonly sides: readonly InsetSide[]
}

type DrawnInset = {readonly width: number; readonly sides: readonly InsetSide[]}

const ruledEdge = (x: number, y: number): DrawnInset | null => {
  if (x === NOTHING && y > NOTHING) return {width: y, sides: ['top']}
  if (x === NOTHING && y < NOTHING) return {width: -y, sides: ['bottom']}
  if (y === NOTHING && x > NOTHING) return {width: x, sides: ['left']}
  if (y === NOTHING && x < NOTHING) return {width: -x, sides: ['right']}
  return null
}

const drawnInset = (lengths: readonly number[]): DrawnInset | null => {
  const [x, y, blur, spread] = lengths
  if (x === undefined || y === undefined || blur !== NOTHING) return null
  const ring = spread ?? NOTHING
  if (x === NOTHING && y === NOTHING) return ring > NOTHING ? {width: ring, sides: INSET_SIDES} : null
  return ring === NOTHING ? ruledEdge(x, y) : null
}

export const readInsetEdge = (value: string): InsetEdge | null => {
  const layers = value.match(SHADOW_LAYERS) ?? []
  for (const [index, layer] of layers.entries()) {
    const cast = castShadow(layer)
    if (!cast?.inset || cast.colour === null || readLab(cast.colour) === null) continue
    const drawn = drawnInset(cast.lengths)
    if (drawn === null) continue
    const remaining = layers.toSpliced(index, ONCE).join(',') || 'none'
    return {width: drawn.width, colour: cast.colour, remaining, sides: drawn.sides}
  }
  return null
}

export const bleedingSides = (insets: Insets): readonly InsetSide[] =>
  INSET_SIDES.filter((side) => insets[side] < -lengthPx)

const INLINE_SIDES: readonly InsetSide[] = ['left', 'right']

const BLOCK_SIDES: readonly InsetSide[] = ['top', 'bottom']

export type BleedAxis = 'inline' | 'block' | 'both'

export const readBleedEdge = (sides: readonly InsetSide[]): BleedAxis => {
  const inline = sides.some((side) => INLINE_SIDES.includes(side))
  const block = sides.some((side) => BLOCK_SIDES.includes(side))
  if (inline && block) return 'both'
  return inline ? 'inline' : 'block'
}

export const spokenBleed = (insets: Insets, sides: readonly InsetSide[]): string =>
  sides.map((side) => `${String(Math.round(-insets[side]))}px past the ${side}`).join(' and ')
