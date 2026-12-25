import {
  authoredAs,
  countsAFittedBase,
  namesAToken,
  namesOnlyWhatTheDesignBinds,
  statesNoRawLength,
  RelationSchema,
  type Absent,
  type Amount,
  type Ratio,
  type Spaced,
  type Token,
} from './amount.js'
import {
  paintProperty,
  readComponents,
  readDesignFill,
  readLab,
  readPageFill,
  readSolidBinding,
  readSolidComponents,
  scoreColor,
  scorePaint,
  statesTransparent,
} from '../check/color-scorer.js'
import {readDifference, readDomParents, readWords, type Ancestry} from '../check/text-scorer.js'
import {readBehaviours, readDesignRole, readPageRole, type Control} from './control.js'
import {
  namedVariable,
  NOTHING_NAMEABLE,
  type Authored,
  type Escape,
  type EscapeDeparture,
  type TokenRead,
} from './escape.js'
import {
  statesAnAmount,
  type Align,
  type Bleed,
  type Fill,
  type Flow,
  type Gap,
  type Pad,
  type PadSide,
  type PadSideWord,
} from './flow.js'
import {readStatedGrowth, saysGrowth, statesAGrowthWord, type Growth} from './growth.js'
import type {Hint} from './hint.js'
import {ARRANGEMENTS, type Arrangement, type Reflow} from './reflow.js'
import {UNSTATED_SPREAD, type Effect, type Unstated} from './effect.js'
import type {Media} from './media.js'
import type {CornerRadius, Radius} from './radius.js'
import {
  readPaddingProperties,
  readPaddingThatReaches,
  sayASquare,
  sayNoNameForIt,
  sayOneAxisOnly,
  sayReach,
  statesASquare,
  statesTheAmount,
  type Reach,
  type SizeAxis,
  type Square,
} from './reach.js'
import {
  drawsItsEdgeAsAVector,
  readVectorStroke,
  STROKE_PAINT,
  STROKE_WIDTH,
  type Stroke,
  type StrokeSide,
} from './stroke.js'
import type {Text} from './text.js'
import type {Paint, Type, Typeface} from './type.js'
import {
  FONT_FAMILY,
  namesTheSameTypeface,
  readDrawn,
  readRenderedFamily,
  readStatedTypeface,
  stackNames,
  statedFaceIsAbsent,
} from './typeface.js'
import {
  FONT_WEIGHT,
  LETTER_SPACING,
  LINE_HEIGHT,
  readRenderedWeight,
  readStyleWeight,
  readTypeLength,
} from '../model/typography.js'
import type {DesignValue, Dialect, Resolved} from '../model/dialect.js'
import type {FomPaint, Surface} from '../model/paint.js'
import {
  CORNERS,
  readCornersBy,
  INSET_SIDES,
  statesACorner,
  type Axis,
  type Box,
  type Corner,
  type Corners,
  type InsetSide,
  type Insets,
} from '../model/geometry.js'
import {anchorsItsPair, type Edge} from '../model/edge.js'
import type {Read} from '../model/stated.js'
import {edgeStanding, type Mapping} from '../model/mapping.js'
import {
  castPlaces,
  UNSTATED,
  type AutoLayout,
  type CssomNode,
  type DomNode,
  type FomEffect,
  type FomKind,
  type FomNode,
  type FomReflow,
  type FomShadow,
  type FomStroke,
} from '../model/nodes.js'
import {namedByTheDesign} from '../model/naming.js'
import type {Ref} from '../model/ref.js'
import type {Tree} from '../model/tree.js'
import {hasArea} from '../pairing/placement.js'
import {readOwnPaint, readPainter, type PaintedBy} from './painted-by.js'
import {readSetup} from './setup.js'
import {lengthFloor, MEASURED_TOLERANCES} from '../pairing/tolerances.js'
import {PROPOSED_UNIT} from '../resolve/ladder-resolver.js'
import type {Unit} from '../resolve/unit-fit.js'
import type {Resolver} from '../services/resolver.js'
import type {Region} from '../tools/schemas.js'
import {readLengthPx} from '../vocabulary/css-harvest.js'

const NO_LENGTH = 0

const NOTHING = 0

const ONCE = 1

const EDGES = 2

const PERCENT = 100

const PAIRED: readonly string[] = ['matched', 'tentative']

type Partnered = {readonly design: Ref; readonly page: Ref}

const partneredBy = (edge: Edge): readonly [string, Partnered] => [edge.left.key, {design: edge.left, page: edge.right}]

const readPagePartners = (mapping: Mapping): ReadonlyMap<string, Partnered> => {
  const pairs = mapping.edges.filter((edge) => {
    if (edge.kind !== 'fom-dom') return false
    const standing = mapping.at(edgeStanding(edge))
    return standing !== null && PAIRED.includes(standing.state)
  })
  const partners = new Map(pairs.filter((edge) => !anchorsItsPair(edge)).map(partneredBy))
  for (const edge of pairs.filter(anchorsItsPair)) partners.set(...partneredBy(edge))
  return partners
}

const SHARE_BAND = Number.parseFloat(MEASURED_TOLERANCES.areaOverlapPercent) / PERCENT

const {lengthPx} = MEASURED_TOLERANCES

const AUTHORED_PX = lengthFloor('declared')

const keysOfTree = (tree: Tree<FomNode>): ReadonlyMap<FomNode, string> =>
  new Map(Object.entries(tree.byKey).map(([key, node]): [FomNode, string] => [node, key]))

export const readRegionKeys = (tree: Tree<FomNode>, region: Region): ReadonlySet<string> => {
  const keys = keysOfTree(tree)
  const under = tree.byKey[region.key]
  const held = new Set<string>()
  if (under === undefined) return held
  const walk = (node: FomNode) => {
    const key = keys.get(node)
    if (key !== undefined) held.add(key)
    for (const child of node.children) walk(child)
  }
  walk(under)
  return held
}

export type HintReading = {
  readonly design: Tree<FomNode>
  readonly page: Tree<DomNode>
  readonly cssom: Tree<CssomNode> | null
  readonly mapping: Mapping
  readonly dialect: Dialect
  readonly resolver: Resolver
  readonly unit: Unit | null
  readonly region: Region
}

export type Span = {readonly start: number; readonly size: number}

type Amounted = {readonly amount: Spaced} | {readonly escape: Escape}

const ABSENT: Absent = 'none'

const drawn = (amount: Spaced): amount is Amount => amount !== ABSENT && !countsAFittedBase(amount)

type Placed = {readonly node: FomNode; readonly dom: DomNode}

type Framed = {readonly node: FomNode; readonly ref: Ref}

export const along = (box: Box, axis: Axis): Span =>
  axis === 'row' ? {start: box.x, size: box.w} : {start: box.y, size: box.h}

const hugs = (boxes: readonly Box[]): Box | null => {
  const [first, ...rest] = boxes
  if (first === undefined) return null
  return rest.reduce((held, box) => {
    const x = Math.min(held.x, box.x)
    const y = Math.min(held.y, box.y)
    return {x, y, w: Math.max(held.x + held.w, box.x + box.w) - x, h: Math.max(held.y + held.h, box.y + box.h) - y}
  }, first)
}

export const readInsets = (outer: Box, inner: Box): Insets => ({
  top: inner.y - outer.y,
  right: outer.x + outer.w - (inner.x + inner.w),
  bottom: outer.y + outer.h - (inner.y + inner.h),
  left: inner.x - outer.x,
})

export const bleedingSides = (insets: Insets): readonly InsetSide[] =>
  INSET_SIDES.filter((side) => insets[side] < -lengthPx)

type ImagePaint = Extract<FomPaint, {readonly layer: 'image'}>

const readImagePaint = (node: FomNode): ImagePaint | null =>
  node.fills.reduce<ImagePaint | null>((held, fill) => held ?? (fill.layer === 'image' ? fill : null), null)

const statesMedia = (node: FomNode): boolean => node.kind === 'image' || readImagePaint(node) !== null

const readSmallestGap = (sides: readonly Span[]): number | null => {
  const ordered = sides.toSorted((left, right) => left.start - right.start)
  const gaps = ordered.flatMap((side, at) => {
    const previous = ordered[at - 1]
    return previous === undefined ? [] : [side.start - (previous.start + previous.size)]
  })
  const apart = gaps.filter((gap) => gap >= -lengthPx)
  return apart.length === 0 ? null : Math.min(...apart)
}

const escapes = (input: {
  readonly target: Ref
  readonly design: Ref
  readonly property: string
  readonly states?: Authored
  readonly built?: Authored
  readonly read?: TokenRead | null
  readonly departure?: EscapeDeparture | null
  readonly why: string
}) =>
  ({
    kind: 'escape',
    ...input,
    states: input.states ?? NOTHING_NAMEABLE,
    built: input.built ?? NOTHING_NAMEABLE,
    read: input.read ?? null,
    departure: input.departure ?? null,
  }) satisfies Escape

const authoredCount = (input: {readonly name: string; readonly multiple: number}): string =>
  input.multiple === ONCE ? `var(${input.name})` : `calc(var(${input.name}) * ${input.multiple})`

const written = (form: string): boolean => form.trim() !== ''

const saidInstead = (amount: Spaced): string => {
  if (typeof amount === 'string') return `${amount}, a relation`
  if (namesAToken(amount)) return authoredAs(amount)
  return `${amount.fitted}, a count off the base the design's own spacings fit`
}

const refusingALength = (input: {
  readonly named: Token | null
  readonly value: DesignValue
  readonly target: Ref
  readonly design: Ref
}): Amounted | null => {
  const {named} = input
  if (named === null) return null
  if (namesOnlyWhatTheDesignBinds(named) || statesNoRawLength(named)) return {amount: named}
  return {
    escape: escapes({
      target: input.target,
      design: input.design,
      property: input.value.property,
      why: `this project names ${authoredAs(named)} for ${input.value.property}, which spells a length rather than naming one, so it hands over the number the design states instead of a name the project has for it`,
    }),
  }
}

const namedToken = (resolved: Extract<Resolved, {tier: 'token'}>): Token | null => {
  if (!written(resolved.authored)) return null
  const binds = resolved.binds
  return {token: resolved.token, as: resolved.authored, ...(binds === undefined ? {} : {binds})}
}

const readAmounted = (input: {
  readonly resolved: Resolved
  readonly value: DesignValue
  readonly target: Ref
  readonly design: Ref
}): Amounted | null => {
  const {resolved, value} = input
  const names = (named: Token | null): Amounted | null =>
    refusingALength({named, value, target: input.target, design: input.design})
  if (resolved.tier === 'bound') return {amount: {binds: resolved.binds}}
  if (resolved.tier === 'token') return names(namedToken(resolved))
  if (resolved.tier === 'utility') return names(written(resolved.className) ? {utility: resolved.className} : null)
  if (resolved.tier === 'unit') {
    const {name} = resolved.declaration
    if (resolved.multiple === NOTHING) return null
    return names({token: name, as: authoredCount({name, multiple: resolved.multiple})})
  }
  if (resolved.tier === 'fitted')
    return {amount: {fitted: authoredCount({name: PROPOSED_UNIT, multiple: resolved.counts})}}
  if (resolved.tier === 'escape') {
    if (!('px' in value) || value.px === NO_LENGTH) return null
    return {
      escape: escapes({
        target: input.target,
        design: input.design,
        property: value.property,
        states: resolved.states,
        built: resolved.built,
        read: resolved.read,
        departure: resolved.departure,
        why: resolved.why,
      }),
    }
  }
  const relation = RelationSchema.safeParse(resolved.value)
  return relation.success ? {amount: relation.data} : null
}

const askTheProject = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly style: CssomNode | null
  readonly value: DesignValue
  readonly node?: FomNode
}): Amounted | null =>
  readAmounted({
    resolved: input.reading.resolver.resolve({
      value: input.value,
      dialect: input.reading.dialect,
      unit: input.reading.unit,
      element: input.style,
      named: input.node === undefined ? null : namedByTheDesign(input.node, input.value.property),
    }),
    value: input.value,
    target: input.target,
    design: input.design,
  })

const countsFromTheUnit = (hint: Hint): boolean => {
  if (hint.kind === 'gap') return countsAFittedBase(hint.amount)
  if (hint.kind === 'pad')
    return INSET_SIDES.some((side) => {
      const amount = hint[side]
      return statesAnAmount(amount) && countsAFittedBase(amount)
    })
  return false
}

const declareUnit = (input: {readonly unit: Unit; readonly target: Ref; readonly design: Ref}): Escape => {
  const {unit} = input
  const left = unit.residuals.length === NOTHING ? '' : `, and ${String(unit.residuals.length)} of them are not`
  return escapes({
    target: input.target,
    design: input.design,
    property: PROPOSED_UNIT,
    why: `the design states ${unit.stated} spacings and ${unit.explained} of them are whole multiples of one base its own spacings fit${left}; that base is fitted from the design's own numbers and is no token either side names, so every pad and gap below states its count of it as a multiple of ${PROPOSED_UNIT}, which nothing declares yet, and declaring ${PROPOSED_UNIT} once at the root, at the base the design's own spacings fit, is what turns those multiples into a name the project has`,
  })
}

const readFlow = (input: {readonly target: Ref; readonly design: Ref; readonly layout: AutoLayout}): Flow => ({
  kind: 'flow',
  target: input.target,
  design: input.design,
  axis: input.layout.axis,
  wrap: input.layout.wrap ? 'at-child-min' : 'none',
  align: input.layout.align,
  justify: input.layout.justify,
})

const SCROLLS: readonly string[] = ['scroll', 'auto']

const WHITESPACE = /\s+/u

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

const childrenWithArea = (dom: DomNode): readonly DomNode[] => dom.children.filter(hasArea)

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

const fitsEveryChild = (input: {readonly dom: DomNode; readonly minChildWidth: number | null}): boolean => {
  const min = input.minChildWidth
  if (min === null) return true
  const count = childrenWithArea(input.dom).length
  return count === NOTHING || count * min <= input.dom.box.w
}

const BECOMES: Readonly<Record<FomReflow['kind'], Arrangement>> = {stack: 'column', wrap: 'wrap', scroll: 'scroll'}

const whyItReads = (input: {
  readonly reflow: FomReflow
  readonly arranges: Arrangement
  readonly count: number
  readonly roomy: boolean
}): string => {
  const {kind, minChildWidth} = input.reflow
  if (!input.roomy)
    return `the design states ${kind} once a child would go under the smallest it states for one, and at the width this run read the page lays its children out as a ${input.arranges}`
  if (minChildWidth === null)
    return `the design states ${kind} without the width it holds from, so no measured width tells ${kind} from the ${input.arranges} the page lays out`
  return `every one of the ${input.count} children still keeps the smallest width the design states for one, so the width this run read is consistent with ${kind} and does not establish it, and the ${ARRANGEMENTS.length} arrangements are indistinguishable here`
}

const readReflow = (input: {
  readonly target: Ref
  readonly design: Ref
  readonly reflow: FomReflow
  readonly dom: DomNode
  readonly style: CssomNode | null
}): readonly Hint[] => {
  const arranges = readArrangement({dom: input.dom, style: input.style})
  if (arranges === null) return []
  const becomes = BECOMES[input.reflow.kind]
  const roomy = fitsEveryChild({dom: input.dom, minChildWidth: input.reflow.minChildWidth})
  if (!roomy && arranges === becomes) return []
  const {minChildWidth} = input.reflow
  const hint: Reflow = {
    kind: 'reflow',
    target: input.target,
    design: input.design,
    on: 'container',
    holds: minChildWidth === null ? 'states-no-smallest-child' : roomy ? 'keeps-it' : 'under-it',
    becomes,
    arranges,
    order: null,
    why: whyItReads({
      reflow: input.reflow,
      arranges,
      count: childrenWithArea(input.dom).length,
      roomy,
    }),
  }
  return [hint]
}

const GAP_OF_AXIS: Readonly<Record<Axis, string>> = {row: 'column-gap', column: 'row-gap'}

const BOTH_AXES: readonly Axis[] = ['row', 'column']

const axesTheLayoutSpans = (layout: AutoLayout): readonly Axis[] => (layout.wrap ? BOTH_AXES : [layout.axis])

export const readDeclaredGap = (input: {readonly style: CssomNode | null; readonly axis: Axis}): number | null => {
  const value = input.style?.properties[GAP_OF_AXIS[input.axis]]
  return value === undefined ? null : readLengthPx(value)
}

export const laidOutGap = (node: {readonly children: readonly {readonly box: Box}[]}, axis: Axis): number | null =>
  readSmallestGap(node.children.map((child) => along(child.box, axis)))

const distributesItsChildren = (layout: AutoLayout): boolean =>
  layout.justify === 'between' || layout.justify === 'around'

export type GapSides = {readonly design: number; readonly page: number; readonly axis: Axis}

const apartBy = (sides: GapSides): number => Math.abs(sides.design - sides.page)

const gapSidesOn = (input: {
  readonly node: FomNode
  readonly dom: DomNode
  readonly style: CssomNode | null
  readonly layout: AutoLayout
  readonly axis: Axis
}): GapSides | null => {
  const {axis} = input
  const stated = axis === input.layout.axis ? input.layout.gap : null
  const declared = stated === null ? null : readDeclaredGap({style: input.style, axis})
  if (stated !== null && declared !== null) return {design: stated, page: declared, axis}
  const laid = laidOutGap(input.dom, axis)
  if (laid === null) return null
  const keeps = stated !== null && !distributesItsChildren(input.layout)
  const design = keeps ? stated : laidOutGap(input.node, axis)
  return design === null ? null : {design, page: laid, axis}
}

export const readGapSides = (input: {
  readonly node: FomNode
  readonly dom: DomNode
  readonly style: CssomNode | null
  readonly axis: Axis
}): GapSides | null => {
  const layout = input.node.autoLayout
  if (layout === null) {
    const laid = laidOutGap(input.dom, input.axis)
    const design = laidOutGap(input.node, input.axis)
    return laid === null || design === null ? null : {design, page: laid, axis: input.axis}
  }
  const read = axesTheLayoutSpans(layout).flatMap((axis): readonly GapSides[] => {
    const sides = gapSidesOn({...input, layout, axis})
    return sides === null ? [] : [sides]
  })
  const [first, ...rest] = read
  if (first === undefined) return null
  return rest.reduce((held, sides) => (apartBy(sides) > apartBy(held) ? sides : held), first)
}

const readGap = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly dom: DomNode
  readonly layout: AutoLayout
  readonly children: readonly Placed[]
  readonly parentGap: number | null
  readonly style: CssomNode | null
}): readonly Hint[] => {
  if (input.layout.gap === null || input.children.length < EDGES) return []
  const sides = readGapSides({node: input.node, dom: input.dom, style: input.style, axis: input.layout.axis})
  if (sides === null) return []
  if (Math.abs(sides.page - sides.design) <= lengthPx) return []
  const statesAGap = (amount: Spaced): readonly Hint[] => {
    const gap: Gap = {kind: 'gap', target: input.target, design: input.design, amount, axis: sides.axis}
    return [gap]
  }
  if (sides.design === NO_LENGTH) return statesAGap(ABSENT)
  const value = {property: GAP_OF_AXIS[sides.axis], px: sides.design}
  const amounted = askTheProject({
    reading: input.reading,
    target: input.target,
    design: input.design,
    style: input.style,
    value,
    node: input.node,
  })
  if (amounted === null) return []
  const sharesItsParentsGap = input.parentGap !== null && Math.abs(input.parentGap - sides.design) <= lengthPx
  if ('escape' in amounted && !sharesItsParentsGap) return [amounted.escape]
  return statesAGap('escape' in amounted ? 'equal' : amounted.amount)
}

type Ends = {readonly leading: InsetSide; readonly trailing: InsetSide}

const SIDES_OF_AXIS: Readonly<Record<Axis, Ends>> = {
  row: {leading: 'left', trailing: 'right'},
  column: {leading: 'top', trailing: 'bottom'},
}

const CROSS_AXIS: Readonly<Record<Axis, Axis>> = {row: 'column', column: 'row'}

type Packed = {readonly leading: boolean; readonly trailing: boolean}

const PACKED_AT_NEITHER_END: Packed = {leading: false, trailing: false}

const PACKED_BY_JUSTIFY: Readonly<Record<Flow['justify'], Packed>> = {
  start: {leading: true, trailing: false},
  end: {leading: false, trailing: true},
  center: PACKED_AT_NEITHER_END,
  between: {leading: true, trailing: true},
  around: PACKED_AT_NEITHER_END,
}

const PACKED_BY_ALIGN: Readonly<Record<Flow['align'], Packed>> = {
  start: {leading: true, trailing: false},
  end: {leading: false, trailing: true},
  center: PACKED_AT_NEITHER_END,
  stretch: {leading: true, trailing: true},
  baseline: PACKED_AT_NEITHER_END,
}

const packedAlongTheAxis = (input: {readonly layout: AutoLayout; readonly inside: number}): Packed =>
  input.layout.justify === 'between' && input.inside < EDGES
    ? PACKED_BY_JUSTIFY.start
    : PACKED_BY_JUSTIFY[input.layout.justify]

const sidesTheBoxesCanTell = (input: {
  readonly layout: AutoLayout
  readonly inside: number
}): ReadonlySet<InsetSide> => {
  const main = SIDES_OF_AXIS[input.layout.axis]
  const cross = SIDES_OF_AXIS[CROSS_AXIS[input.layout.axis]]
  const lengthwise = packedAlongTheAxis(input)
  const crosswise = input.layout.wrap ? PACKED_AT_NEITHER_END : PACKED_BY_ALIGN[input.layout.align]
  return new Set<InsetSide>([
    ...(lengthwise.leading ? [main.leading] : []),
    ...(lengthwise.trailing ? [main.trailing] : []),
    ...(crosswise.leading ? [cross.leading] : []),
    ...(crosswise.trailing ? [cross.trailing] : []),
  ])
}

const statedPad = (style: CssomNode | null, side: InsetSide): number | null => {
  const value = style?.properties[`padding-${side}`]
  return value === undefined ? null : readLengthPx(value)
}

type ObservedPad = {readonly px: number; readonly read: Read}

const observedPad = (input: {
  readonly style: CssomNode | null
  readonly side: InsetSide
  readonly insets: Insets | null
  readonly tellable: ReadonlySet<InsetSide>
}): ObservedPad | null => {
  const stated = statedPad(input.style, input.side)
  if (stated !== null) return {px: stated, read: 'declared'}
  if (input.insets === null || !input.tellable.has(input.side)) return null
  return {px: input.insets[input.side], read: 'measured'}
}

const containsItsChildren = (insets: Insets): boolean => INSET_SIDES.every((side) => insets[side] >= -lengthPx)

const readContainedInsets = (outer: Box, inner: Box | null): Insets | null => {
  if (inner === null) return null
  const insets = readInsets(outer, inner)
  return containsItsChildren(insets) ? insets : null
}

type SideRead = {readonly says: PadSide; readonly escape: Escape | null}

const SIDE_AGREED: PadSideWord = 'agreed'

const SIDE_UNSTATED: PadSideWord = 'unstated'

const SIDE_UNREAD: PadSideWord = 'unread'

const SIDE_UNNAMED: PadSideWord = 'unnamed'

const SIDES_THAT_CLAIM_NOTHING: readonly PadSide[] = [SIDE_AGREED, SIDE_UNSTATED, SIDE_UNREAD]

const departsAtTheSide = (read: SideRead): boolean => !SIDES_THAT_CLAIM_NOTHING.includes(read.says)

const readPad = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly dom: DomNode
  readonly style: CssomNode | null
  readonly layout: AutoLayout
}): readonly Hint[] => {
  const wanted = input.layout.padding
  if (wanted === null) return []
  const inside = input.dom.children.filter(hasArea)
  const insets = readContainedInsets(input.dom.box, hugs(inside.map((child) => child.box)))
  const tellable = sidesTheBoxesCanTell({layout: input.layout, inside: inside.length})
  const resolve = (property: string, px: number) =>
    readAmounted({
      resolved: input.reading.resolver.resolve({
        value: {property, px},
        dialect: input.reading.dialect,
        unit: input.reading.unit,
        element: input.style,
        named: namedByTheDesign(input.node, property),
      }),
      value: {property, px},
      target: input.target,
      design: input.design,
    })
  const readSide = (side: InsetSide): SideRead => {
    const want = wanted[side]
    if (want === null) return {says: SIDE_UNSTATED, escape: null}
    const observed = observedPad({style: input.style, side, insets, tellable})
    if (observed === null) return {says: SIDE_UNREAD, escape: null}
    if (Math.abs(observed.px - want) <= lengthFloor(observed.read)) return {says: SIDE_AGREED, escape: null}
    if (want === NO_LENGTH) return {says: ABSENT, escape: null}
    const property = `padding-${side}`
    const amounted = resolve(property, want)
    if (amounted === null)
      return {
        says: SIDE_UNNAMED,
        escape: escapes({
          target: input.target,
          design: input.design,
          property,
          why: `the design states ${property} at this node and the project answered it with no name at all, so the side is reported unnamed and nothing here names what the design states on it`,
        }),
      }
    return 'escape' in amounted ? {says: SIDE_UNNAMED, escape: amounted.escape} : {says: amounted.amount, escape: null}
  }
  const sides = {top: readSide('top'), right: readSide('right'), bottom: readSide('bottom'), left: readSide('left')}
  const read = Object.values(sides)
  if (!read.some(departsAtTheSide)) return []
  const refused = read.flatMap((one) => (one.escape === null ? [] : [one.escape]))
  if (!read.some((one) => statesAnAmount(one.says))) return refused
  const pad: Pad = {
    kind: 'pad',
    target: input.target,
    design: input.design,
    top: sides.top.says,
    right: sides.right.says,
    bottom: sides.bottom.says,
    left: sides.left.says,
  }
  return [...refused, pad]
}

const GROWTH_WORDS: Readonly<Record<string, string>> = {fill: 'FILL', hug: 'HUG'}

const readGrowthWord = (input: {readonly node: FomNode; readonly parent: FomNode}): string | null => {
  const layout = input.parent.autoLayout
  const sizing = input.node.sizing
  const grows = layout === null ? null : (sizing?.[layout.axis === 'row' ? 'h' : 'v'] ?? null)
  if (grows !== null) return GROWTH_WORDS[grows] ?? null
  return input.node.constraints?.horizontal === 'stretch' ? 'STRETCH' : null
}

const readFill = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly dom: DomNode
  readonly parent: Placed
  readonly style: CssomNode | null
}): readonly Hint[] => {
  const word = readGrowthWord({node: input.node, parent: input.parent.node})
  if (word === null) return []
  const axis = input.parent.node.autoLayout?.axis ?? 'row'
  const wanted = along(input.node.box, axis).size / Math.max(along(input.parent.node.box, axis).size, 1)
  const built = along(input.dom.box, axis).size / Math.max(along(input.parent.dom.box, axis).size, 1)
  const grows = word !== 'HUG'
  if (grows ? built >= wanted - SHARE_BAND : built <= wanted + SHARE_BAND) return []
  const resolved = input.reading.resolver.resolve({
    value: {property: 'flex', text: word},
    dialect: input.reading.dialect,
    unit: input.reading.unit,
    element: input.style,
  })
  if (resolved.tier !== 'intrinsic') return []
  const share = RelationSchema.safeParse(resolved.value)
  if (!share.success) return []
  const fill: Fill = {
    kind: 'fill',
    target: input.target,
    design: input.design,
    share: share.data,
    basis: 'content',
  }
  return [fill]
}

const readAlign = (input: {
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly dom: DomNode
  readonly parent: Placed
  readonly siblings: readonly Placed[]
}): readonly Hint[] => {
  const layout = input.parent.node.autoLayout
  if (layout === null) return []
  const ordered = input.siblings.toSorted(
    (left, right) => along(left.node.box, layout.axis).start - along(right.node.box, layout.axis).start,
  )
  const at = ordered.findIndex((placed) => placed.node === input.node)
  const previous = ordered[at - 1]
  if (at !== ordered.length - 1 || previous === undefined) return []
  const slack = (before: Box, box: Box) => {
    const left = along(before, layout.axis)
    return along(box, layout.axis).start - (left.start + left.size)
  }
  const pushed = (layout.gap ?? NO_LENGTH) + lengthPx
  if (slack(previous.node.box, input.node.box) <= pushed) return []
  if (slack(previous.dom.box, input.dom.box) > pushed) return []
  const align: Align = {kind: 'align', target: input.target, design: input.design, push: 'end'}
  return [align]
}

export const FONT_SIZE = 'font-size'

const readTypeSize = (style: CssomNode | null): number | null => {
  const value = style?.properties[FONT_SIZE]
  return value === undefined ? null : readLengthPx(value)
}

const readTypefaceDeparture = (input: {readonly node: FomNode; readonly style: CssomNode | null}): Typeface | null => {
  const states = readStatedTypeface(input.node.text?.typography.family)
  if (states === null) return null
  const asks = readRenderedFamily(input.style?.properties[FONT_FAMILY])
  if (asks === null) return null
  const draws = readDrawn(input.style?.face)
  const read: Typeface = {states, asks, draws}
  if (statedFaceIsAbsent({stated: states, drawn: draws})) return read
  if (draws.drew === 'family') return namesTheSameTypeface(states, draws.family) ? null : read
  if (asks.renders === 'deferred') return stackNames(asks.stack, states.family) ? null : read
  return namesTheSameTypeface(states, asks.family) ? null : read
}

type StatedType = {readonly typeface: Typeface | null; readonly weight: string | null}

const readWeightDeparture = (input: {readonly node: FomNode; readonly style: CssomNode | null}): string | null => {
  const typography = input.node.text?.typography
  if (typography === undefined) return null
  const states = typography.weight ?? readStyleWeight(readStatedTypeface(typography.family)?.style)
  const asks = readRenderedWeight(input.style?.properties[FONT_WEIGHT])
  if (states === null || asks === null || asks === states) return null
  return String(Math.round(states))
}

type TypeLength = {readonly property: string; readonly stated: number}

const departingLengths = (input: {readonly node: FomNode; readonly style: CssomNode | null}): readonly TypeLength[] => {
  const typography = input.node.text?.typography
  if (typography === undefined) return []
  const fontSize = readTypeSize(input.style)
  const stated: readonly (readonly [string, number | null])[] = [
    [FONT_SIZE, typography.size],
    [LINE_HEIGHT, typography.lineHeight],
    [LETTER_SPACING, typography.letterSpacing],
  ]
  return stated.flatMap(([property, px]): readonly TypeLength[] => {
    if (px === null) return []
    const built = readTypeLength({property, value: input.style?.properties[property], fontSize})
    if (built === null || Math.abs(built - px) <= AUTHORED_PX) return []
    return [{property, stated: px}]
  })
}

type TypeAmount = {readonly property: string; readonly token: Type['token']; readonly escape: Escape | null}

const readTypeAmount = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly style: CssomNode | null
  readonly node: FomNode
  readonly length: TypeLength
}): TypeAmount => {
  const {property, stated} = input.length
  const value: DesignValue = {property, px: stated}
  const amounted = askTheProject({
    reading: input.reading,
    target: input.target,
    design: input.design,
    style: input.style,
    value,
    node: input.node,
  })
  const unnamed: TypeAmount = {property, token: null, escape: null}
  if (amounted === null) return unnamed
  if ('escape' in amounted) return {...unnamed, escape: amounted.escape}
  const {amount} = amounted
  if (namesAToken(amount)) return {property, token: amount, escape: null}
  return {
    ...unnamed,
    escape: escapes({
      target: input.target,
      design: input.design,
      property,
      why: `the project answers ${property} with ${saidInstead(amount)}, and a type step is a token`,
    }),
  }
}

const statesType = (type: Type): boolean =>
  type.token !== null ||
  type.leading !== null ||
  type.tracking !== null ||
  type.typeface !== null ||
  type.weight !== null

const readType = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly style: CssomNode | null
}): readonly Hint[] => {
  const faced: StatedType = {
    typeface: readTypefaceDeparture({node: input.node, style: input.style}),
    weight: readWeightDeparture({node: input.node, style: input.style}),
  }
  const amounts = departingLengths({node: input.node, style: input.style}).map((length) =>
    readTypeAmount({
      reading: input.reading,
      target: input.target,
      design: input.design,
      style: input.style,
      node: input.node,
      length,
    }),
  )
  const tokenAt = (property: string): Type['token'] => amounts.find((one) => one.property === property)?.token ?? null
  const departures = amounts.flatMap((one): readonly Escape[] => (one.escape === null ? [] : [one.escape]))
  const type: Type = {
    kind: 'type',
    target: input.target,
    design: input.design,
    token: tokenAt(FONT_SIZE),
    leading: tokenAt(LINE_HEIGHT),
    tracking: tokenAt(LETTER_SPACING),
    typeface: faced.typeface,
    weight: faced.weight,
    measure: null,
    lines: null,
    trim: null,
  }
  return statesType(type) ? [...departures, type] : departures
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

type StatedCorner = {readonly corner: Corner; readonly px: number}

const departsAt = (input: {readonly stated: Corners; readonly built: Corners; readonly corner: Corner}): boolean => {
  const design = input.stated[input.corner]
  const page = input.built[input.corner]
  return design !== null && page !== null && Math.abs(page - design) > AUTHORED_PX
}

const sameAmount = (named: readonly StatedCorner[], first: StatedCorner): boolean =>
  named.every((one) => Math.abs(one.px - first.px) <= AUTHORED_PX)

const readRounded = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly style: CssomNode | null
}): readonly Hint[] => {
  const stated = input.node.radius
  const built = readPageCorners(input.style)
  if (stated === null || built === null) return []
  if (!CORNERS.some((corner) => departsAt({stated, built, corner}))) return []
  const named = CORNERS.flatMap((corner): readonly StatedCorner[] => {
    const px = stated[corner]
    return px === null ? [] : [{corner, px}]
  })
  const [first] = named
  if (first === undefined) return []
  const readAmount = (px: number, property: string): Amounted | null =>
    readAmounted({
      resolved: input.reading.resolver.resolve({
        value: {property, px},
        dialect: input.reading.dialect,
        unit: input.reading.unit,
        element: input.style,
        named: namedByTheDesign(input.node, property),
      }),
      value: {property, px},
      target: input.target,
      design: input.design,
    })
  const roundedBy = (px: number, property: string): Token | Escape | null => {
    const amounted = readAmount(px, property)
    if (amounted === null) return null
    if ('escape' in amounted) return amounted.escape
    if (!namesAToken(amounted.amount))
      return escapes({
        target: input.target,
        design: input.design,
        property,
        why: `the project answers ${property} with ${saidInstead(amounted.amount)}, and a corner radius is a token`,
      })
    return amounted.amount
  }
  if (named.length === CORNERS.length && sameAmount(named, first)) {
    const every = roundedBy(first.px, BORDER_RADIUS)
    if (every === null) return []
    if ('kind' in every) return [every]
    const radius: Radius = {kind: 'radius', target: input.target, design: input.design, corners: every}
    return [radius]
  }
  const asked = named.map((one) => ({one, said: roundedBy(one.px, cornerProperty(one.corner))}))
  const refused = asked.flatMap(({said}) => (said !== null && 'kind' in said ? [said] : []))
  const corners = asked.flatMap(({one, said}): readonly CornerRadius[] =>
    said !== null && !('kind' in said) ? [{corner: one.corner, radius: said}] : [],
  )
  const [stand] = corners
  if (stand === undefined) return refused
  const radius: Radius = {
    kind: 'radius',
    target: input.target,
    design: input.design,
    corners: [stand, ...corners.slice(ONCE)],
  }
  return [...refused, radius]
}

const WIDTH: SizeAxis = 'width'

const HEIGHT: SizeAxis = 'height'

type FixedAxis = {readonly axis: SizeAxis; readonly growth: 'h' | 'v'; readonly dim: 'w' | 'h'}

export const FIXED_AXES: readonly FixedAxis[] = [
  {axis: WIDTH, growth: 'h', dim: 'w'},
  {axis: HEIGHT, growth: 'v', dim: 'h'},
]

const STATES_A_SIZE: readonly FomKind[] = ['frame', 'instance', 'component']

export const fixesTheAxis = (input: {
  readonly node: FomNode
  readonly parent: FomNode | null
  readonly axis: FixedAxis
}): boolean => {
  const {node, parent, axis} = input
  if (!STATES_A_SIZE.includes(node.kind) || node.sizing?.[axis.growth] !== 'fixed') return false
  return parent === null || node.box[axis.dim] <= parent.box[axis.dim] + lengthPx
}

type Named =
  | {readonly names: 'amount'; readonly amount: Token}
  | {readonly names: 'escape'; readonly escape: Escape}
  | {readonly names: 'nothing'; readonly said: string}

const readProjectName = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly style: CssomNode | null
  readonly property: string
  readonly px: number
}): Named => {
  const value = {property: input.property, px: input.px}
  const amounted = askTheProject({
    reading: input.reading,
    target: input.target,
    design: input.design,
    style: input.style,
    value,
  })
  if (amounted === null)
    return {names: 'nothing', said: `this project states no ${input.property} it could be named by at all`}
  if ('escape' in amounted) return {names: 'escape', escape: amounted.escape}
  const {amount} = amounted
  if (!namesAToken(amount))
    return {names: 'nothing', said: `this project answers ${input.property} with ${saidInstead(amount)}`}
  return {names: 'amount', amount}
}

const readSquare = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly style: CssomNode | null
}): readonly Hint[] => {
  const ask = (property: string): Named =>
    readProjectName({
      reading: input.reading,
      target: input.target,
      design: input.design,
      style: input.style,
      property,
      px: input.node.box.w,
    })
  const across = ask(WIDTH)
  const alongIt = ask(HEIGHT)
  const unnamed = (why: string): readonly Hint[] => [
    escapes({target: input.target, design: input.design, property: WIDTH, why}),
  ]
  if (across.names === 'escape') return [across.escape]
  if (alongIt.names === 'escape') return [alongIt.escape]
  const named = [across, alongIt].flatMap((side) => (side.names === 'amount' ? [side.amount] : []))
  const [sizesAcross, sizesAlong] = named
  if (sizesAcross === undefined || sizesAlong === undefined) {
    const [unnameable] = [across, alongIt].flatMap((side) => (side.names === 'nothing' ? [side.said] : []))
    return unnamed(
      `the design draws a square that holds no text, which is the one shape nothing inside it sizes, and ${unnameable ?? 'this project states no name for it'}`,
    )
  }
  if (authoredAs(sizesAcross) !== authoredAs(sizesAlong))
    return unnamed(sayOneAxisOnly({across: authoredAs(sizesAcross), along: authoredAs(sizesAlong)}))
  const square: Square = {
    kind: 'square',
    target: input.target,
    design: input.design,
    step: sizesAcross,
    why: sayASquare(sizesAcross),
  }
  return [square]
}

const readFixed = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly parent: FomNode | null
  readonly dom: DomNode
  readonly style: CssomNode | null
}): readonly Hint[] => {
  const fixed = FIXED_AXES.filter((one) => fixesTheAxis({node: input.node, parent: input.parent, axis: one}))
  const departing = fixed.filter((one) => Math.abs(input.dom.box[one.dim] - input.node.box[one.dim]) > lengthPx)
  if (departing.length === NOTHING) return []
  if (fixed.length === FIXED_AXES.length && statesASquare(input.node))
    return readSquare({
      reading: input.reading,
      target: input.target,
      design: input.design,
      node: input.node,
      style: input.style,
    })
  return departing.flatMap((one): readonly Hint[] => {
    const {axis} = one
    const padding = readPaddingThatReaches({node: input.node, axis})
    const properties = readPaddingProperties(axis)
    if (!statesTheAmount(padding))
      return [
        {
          kind: 'reach',
          target: input.target,
          design: input.design,
          axis,
          pads: padding,
          why: sayReach({axis, pads: padding}),
        } satisfies Reach,
      ]
    const asked = properties.map((property) => ({
      property,
      named: readProjectName({
        reading: input.reading,
        target: input.target,
        design: input.design,
        style: input.style,
        property,
        px: padding.px,
      }),
    }))
    const [named] = asked.flatMap((ask) => (ask.named.names === 'amount' ? [ask.named.amount] : []))
    const [first] = asked
    if (named === undefined || first === undefined) {
      if (first === undefined) return []
      if (first.named.names === 'escape') return [first.named.escape]
      return [
        escapes({
          target: input.target,
          design: input.design,
          property: first.property,
          why: sayNoNameForIt({axis, said: first.named.names === 'nothing' ? first.named.said : ''}),
        }),
      ]
    }
    const pads = {names: 'stated', amount: named} as const
    return [
      {
        kind: 'reach',
        target: input.target,
        design: input.design,
        axis,
        pads,
        why: sayReach({axis, pads}),
      } satisfies Reach,
    ]
  })
}

const readGrowth = (input: {
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly parent: FomNode | null
  readonly style: CssomNode | null
}): readonly Hint[] =>
  FIXED_AXES.flatMap((one): readonly Hint[] => {
    const states = input.parent === null ? null : (input.node.sizing?.[one.growth] ?? null)
    if (states === null) return []
    const built = readStatedGrowth({style: input.style, axis: one.axis})
    if (built === null) return []
    if (!statesAGrowthWord(built))
      return [
        escapes({
          target: input.target,
          design: input.design,
          property: one.axis,
          built: built.authored,
          why: `the design states a ${one.axis} that ${saysGrowth[states]} and the rule the cascade leaves standing answers ${one.axis} with "${built.unrecognised}", which this reader cannot read as a fill, a hug or a length, so it says nothing about how the page arrives at that ${one.axis} rather than reading a rule that lost`,
        }),
      ]
    if (built.growth === states) return []
    const growth: Growth = {
      kind: 'growth',
      target: input.target,
      design: input.design,
      axis: one.axis,
      states,
      builds: built.growth,
      authored: built.authored,
      why: `the design states a ${one.axis} that ${saysGrowth[states]} and the page states a ${one.axis} that ${saysGrowth[built.growth]}, so the two arrive at that ${one.axis} differently and a length compared at one width would not say so`,
    }
    return [growth]
  })

const readSays = (input: {
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly dom: DomNode
  readonly parents: Ancestry
}): readonly Hint[] => {
  const words = readWords({node: input.node, dom: input.dom, parents: input.parents})
  if (words === null) return []
  const difference = readDifference(words)
  if (difference === null) return []
  const text: Text = {
    kind: 'text',
    target: input.target,
    design: input.design,
    says: words.design,
    renders: words.page,
    difference,
  }
  return [text]
}

const readControl = (input: {
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly dom: DomNode
}): readonly Hint[] => {
  const role = readDesignRole(input.node)
  if (role === null || readPageRole(input.dom) === role) return []
  const control: Control = {
    kind: 'control',
    target: input.target,
    design: input.design,
    role,
    behaviours: [...readBehaviours(role)],
  }
  return [control]
}

const readPaintedBy = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly dom: DomNode
  readonly style: CssomNode | null
  readonly parents: Ancestry
}): readonly Hint[] => {
  const fill = readDesignFill(input.node)
  if (fill === null || fill.surface !== 'flat') return []
  if (readOwnPaint(input.style) !== 'transparent') return []
  const painter = readPainter({dom: input.dom, parents: input.parents, cssom: input.reading.cssom})
  if (painter === null) return []
  const paintedBy: PaintedBy = {
    kind: 'painted-by',
    target: input.target,
    design: input.design,
    parent: {model: 'dom', key: painter.key},
    layer: painter.layer,
  }
  return [paintedBy]
}

const readPaint = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly style: CssomNode | null
}): readonly Hint[] => {
  const fill = readDesignFill(input.node)
  if (fill === null) return []
  const built = readPageFill(input.style ?? undefined, fill.surface)
  if (built === null) return []
  const property = paintProperty(fill.surface)
  if (scorePaint({design: fill.color, page: built, surface: fill.surface, variable: fill.variable}) !== 'differs')
    return []
  const resolved = input.reading.resolver.resolve({
    value: {property, color: fill.color, renders: built, variable: fill.variable},
    dialect: input.reading.dialect,
    unit: input.reading.unit,
    element: input.style,
    named: namedByTheDesign(input.node, property),
  })
  if (resolved.tier === 'escape')
    return [
      escapes({
        target: input.target,
        design: input.design,
        property,
        states: resolved.states,
        built: resolved.built,
        read: resolved.read,
        departure: resolved.departure,
        why: resolved.why,
      }),
    ]
  if (resolved.tier !== 'token') return []
  const binds = resolved.binds
  const paint: Paint = {
    kind: 'paint',
    target: input.target,
    design: input.design,
    stack: [
      {
        layer: 'solid',
        color: {token: resolved.token, as: resolved.authored, ...(binds === undefined ? {} : {binds})},
      },
    ],
  }
  return [paint]
}

const EDGE: Surface = 'text-or-edge'

const BORDER_WIDTH = 'border-width'

const BORDER_COLOR = 'border-color'

const BOX_SHADOW = 'box-shadow'

const STROKE_SIDES: Readonly<Record<InsetSide, StrokeSide>> = {
  top: 'top',
  right: 'end',
  bottom: 'bottom',
  left: 'start',
}

const statedWeight = (stroke: FomStroke, side: InsetSide): number => stroke.sides?.[side] ?? stroke.weight

type PageStroke = {readonly widths: Insets; readonly colours: Readonly<Record<InsetSide, string | null>>}

const sideWidth = (style: CssomNode, side: InsetSide): number | null => {
  const painted = style.properties[`border-${side}-width`]
  return painted === undefined ? null : readLengthPx(painted)
}

const sideColour = (style: CssomNode, side: InsetSide): string | null =>
  style.properties[`border-${side}-color`] ?? null

const vectorStroke = (style: CssomNode): PageStroke | null => {
  const vector = readVectorStroke(style.properties)
  if (vector === null) return null
  const {width, colour} = vector
  return {
    widths: {top: width, right: width, bottom: width, left: width},
    colours: {top: colour, right: colour, bottom: colour, left: colour},
  }
}

const readPageStroke = (input: {readonly style: CssomNode | null; readonly tag: string}): PageStroke | null => {
  const {style} = input
  if (style === null) return null
  if (drawsItsEdgeAsAVector(input.tag)) return vectorStroke(style)
  const top = sideWidth(style, 'top')
  const right = sideWidth(style, 'right')
  const bottom = sideWidth(style, 'bottom')
  const left = sideWidth(style, 'left')
  if (top === null || right === null || bottom === null || left === null) return null
  const colours = {
    top: sideColour(style, 'top'),
    right: sideColour(style, 'right'),
    bottom: sideColour(style, 'bottom'),
    left: sideColour(style, 'left'),
  }
  return {widths: {top, right, bottom, left}, colours}
}

type AskedEdge = {readonly width: string; readonly colour: string}

const BORDERED_EDGE: AskedEdge = {width: BORDER_WIDTH, colour: BORDER_COLOR}

const VECTOR_EDGE: AskedEdge = {width: STROKE_WIDTH, colour: STROKE_PAINT}

const strokeUnread = (input: {
  readonly target: Ref
  readonly design: Ref
  readonly stroke: FomStroke
  readonly edge: AskedEdge
}): Escape =>
  escapes({
    target: input.target,
    design: input.design,
    property: input.edge.width,
    states: namedVariable(readSolidBinding(input.stroke.paints)),
    why: `the design states a stroke and the page was not read for ${input.edge.width} or ${input.edge.colour}, so neither a departure nor an agreement is established here`,
  })

const paintedEdge = (page: PageStroke): string | null =>
  INSET_SIDES.reduce<string | null>(
    (held, side) => held ?? (page.widths[side] > NO_LENGTH ? page.colours[side] : null),
    null,
  )

const colourDeparts = (input: {readonly stroke: FomStroke; readonly page: PageStroke}): boolean => {
  const colour = readSolidComponents(input.stroke.paints)
  if (colour === null) return false
  const edges = INSET_SIDES.flatMap((side) => {
    const painted = input.page.colours[side]
    return input.page.widths[side] > NO_LENGTH && painted !== null ? [painted] : []
  })
  return edges.some((painted) => scoreColor({design: colour, page: painted, surface: EDGE}) === 'differs')
}

type Ask = {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly style: CssomNode | null
  readonly node?: FomNode
}

const asked = (ask: Ask, value: DesignValue): Amounted | null =>
  readAmounted({
    resolved: ask.reading.resolver.resolve({
      value,
      dialect: ask.reading.dialect,
      unit: ask.reading.unit,
      element: ask.style,
      named: ask.node === undefined ? null : namedByTheDesign(ask.node, value.property),
    }),
    value,
    target: ask.target,
    design: ask.design,
  })

const namedAmount = (amounted: Amounted | null): Token | null => {
  if (amounted === null || 'escape' in amounted) return null
  const {amount} = amounted
  return typeof amount === 'string' || countsAFittedBase(amount) ? null : amount
}

type StrokeSides = {readonly sides: Stroke['sides']} | {readonly escape: Escape}

const askStrokeSides = (ask: Ask, stroke: FomStroke): StrokeSides => {
  const held = stroke.sides
  if (held === null) return {sides: []}
  const drawing = INSET_SIDES.filter((side) => held[side] > NO_LENGTH && held[side] !== stroke.weight)
  const amounted = drawing.map((side) => ({side, amount: asked(ask, {property: BORDER_WIDTH, px: held[side]})}))
  const [refused] = amounted.flatMap((one) =>
    one.amount !== null && 'escape' in one.amount ? [one.amount.escape] : [],
  )
  if (refused !== undefined) return {escape: refused}
  return {
    sides: amounted.flatMap((one) => {
      if (one.amount === null || 'escape' in one.amount) return []
      const weight = one.amount.amount
      return drawn(weight) ? [{side: STROKE_SIDES[one.side], weight}] : []
    }),
  }
}

const readStroke = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly dom: DomNode
  readonly style: CssomNode | null
}): readonly Hint[] => {
  const {stroke} = input.node
  if (stroke === null) return []
  const edge = drawsItsEdgeAsAVector(input.dom.tag) ? VECTOR_EDGE : BORDERED_EDGE
  const unread = () => [strokeUnread({target: input.target, design: input.design, stroke, edge})]
  const page = readPageStroke({style: input.style, tag: input.dom.tag})
  if (page === null) return unread()
  const weights = INSET_SIDES.some((side) => Math.abs(statedWeight(stroke, side) - page.widths[side]) > AUTHORED_PX)
  if (!weights && !colourDeparts({stroke, page})) return []
  const colour = readSolidComponents(stroke.paints)
  if (colour === null) return unread()
  const strokeVariable = readSolidBinding(stroke.paints)
  const ask: Ask = {
    reading: input.reading,
    target: input.target,
    design: input.design,
    style: input.style,
    node: input.node,
  }
  const weight = asked(ask, {property: BORDER_WIDTH, px: stroke.weight})
  const named = asked(ask, {
    property: BORDER_COLOR,
    color: colour,
    renders: paintedEdge(page),
    variable: strokeVariable,
  })
  if (weight === null || named === null) return []
  if ('escape' in weight) return [weight.escape]
  if ('escape' in named) return [named.escape]
  if (!drawn(weight.amount) || !namesAToken(named.amount)) return []
  const sides = askStrokeSides(ask, stroke)
  if ('escape' in sides) return [sides.escape]
  const hint: Stroke = {
    kind: 'stroke',
    target: input.target,
    design: input.design,
    align: stroke.align,
    weight: weight.amount,
    color: named.amount,
    sides: sides.sides,
  }
  return [hint]
}

const SHADOW_LENGTHS = /(-?\d+(?:\.\d+)?)px/gu

const SHADOW_COLOUR = /(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([^)]*\)|#[0-9a-fA-F]{3,8}/u

const NO_SHADOW = 'none'

const SHADOW_PARTS = 3

const readShadows = (effects: readonly FomEffect[]): readonly FomShadow[] =>
  effects.flatMap((effect) => ('blur' in effect ? [effect] : []))

export type PageShadow = {readonly lengths: readonly number[]; readonly colour: string | null; readonly inset: boolean}

const NOTHING_CAST: PageShadow = {lengths: [], colour: null, inset: false}

const SHADOW_LAYERS = /(?:[^(,]|\([^)]*\))+/gu

const PAINTED_INSIDE = /(?:^|\s)inset(?:\s|$)/u

const INNER_SHADOW: FomShadow['layer'] = 'inner-shadow'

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

const readPageShadow = (input: {readonly style: CssomNode | null; readonly layer: string}): PageShadow | string => {
  const stated = input.style?.properties[BOX_SHADOW]
  if (stated === undefined)
    return `the design states a ${input.layer} and the page was not read for ${BOX_SHADOW}, so neither a departure nor an agreement is established here`
  if (stated.trim() === NO_SHADOW) return NOTHING_CAST
  return (
    castShadow(stated) ??
    `the design states a ${input.layer} and the page answers ${BOX_SHADOW} with "${stated.trim()}", which no measured offset could be read from`
  )
}

const shadowDeparts = (input: {readonly shadow: FomShadow; readonly page: PageShadow}): boolean => {
  const {lengths} = input.page
  if (lengths.length < SHADOW_PARTS) return true
  if ((input.shadow.layer === INNER_SHADOW) !== input.page.inset) return true
  const stated = castPlaces(input.shadow)
  if (stated.some((px, at) => px !== UNSTATED && Math.abs(px - (lengths[at] ?? NO_LENGTH)) > AUTHORED_PX)) return true
  const {colour} = input.page
  if (colour === null || readLab(colour) === null) return false
  return scoreColor({design: readComponents(input.shadow.color), page: colour, surface: EDGE}) === 'differs'
}

type ShadowAmounts = {
  readonly x: Token
  readonly y: Token
  readonly blur: Token
  readonly spread: Token | Unstated
  readonly color: Token
}

const readShadowAmounts = (input: {
  readonly ask: Ask
  readonly shadow: FomShadow
  readonly page: PageShadow
}): ShadowAmounts | null => {
  const {ask, shadow} = input
  const length = (px: number) => namedAmount(asked(ask, {property: BOX_SHADOW, px}))
  const x = length(shadow.x)
  const y = length(shadow.y)
  const blur = length(shadow.blur)
  const spread = shadow.spread === UNSTATED ? UNSTATED_SPREAD : length(shadow.spread)
  const color = namedAmount(
    asked(ask, {
      property: BOX_SHADOW,
      color: readComponents(shadow.color),
      renders: input.page.colour,
      variable: shadow.color.token,
    }),
  )
  if (x === null || y === null || blur === null || spread === null || color === null) return null
  return {x, y, blur, spread, color}
}

const whyNoShadowAmount = (input: {
  readonly reading: HintReading
  readonly shadow: FomShadow
  readonly style: CssomNode | null
}): string => {
  const {dialect, unit, resolver} = input.reading
  const refused = resolver.resolve({
    value: {property: BOX_SHADOW, px: input.shadow.blur},
    dialect,
    unit,
    element: input.style,
  })
  if (refused.tier === 'escape') return refused.why
  return `the project writes no token or utility a ${input.shadow.layer} can state its blur and its colour with`
}

const readEffect = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly style: CssomNode | null
}): readonly Hint[] => {
  const [shadow] = readShadows(input.node.effects)
  if (shadow === undefined) return []
  const unsaid = {
    target: input.target,
    design: input.design,
    property: BOX_SHADOW,
    states: namedVariable(shadow.color.token),
  }
  const page = readPageShadow({style: input.style, layer: shadow.layer})
  if (typeof page === 'string') return [escapes({...unsaid, why: page})]
  if (!shadowDeparts({shadow, page})) return []
  const ask: Ask = {
    reading: input.reading,
    target: input.target,
    design: input.design,
    style: input.style,
    node: input.node,
  }
  const named = readShadowAmounts({ask, shadow, page})
  if (named === null)
    return [escapes({...unsaid, why: whyNoShadowAmount({reading: input.reading, shadow, style: input.style})})]
  const hint: Effect = {
    kind: 'effect',
    target: input.target,
    design: input.design,
    layers: [{layer: shadow.layer, x: named.x, y: named.y, blur: named.blur, spread: named.spread, color: named.color}],
  }
  return [hint]
}

const readRatio = (box: Box): Ratio | null =>
  box.w > NO_LENGTH && box.h > NO_LENGTH ? `${String(box.w)} / ${String(box.h)}` : null

const readMedia = (input: {
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly dom: DomNode
}): readonly Hint[] => {
  const {node} = input
  if (!statesMedia(node)) return []
  const ratio = readRatio(node.box)
  if (ratio === null) return []
  const paint = readImagePaint(node)
  const media: Media = {
    kind: 'media',
    target: input.target,
    design: input.design,
    as: paint !== null && node.children.some(hasArea) ? 'background' : 'photo',
    ratio,
    size: null,
    fit: paint === null ? null : paint.fit,
    decorative: input.dom.marks[0]?.decorative ?? null,
  }
  return [media]
}

const INLINE_SIDES: readonly InsetSide[] = ['left', 'right']

const BLOCK_SIDES: readonly InsetSide[] = ['top', 'bottom']

export const readBleedEdge = (sides: readonly InsetSide[]): Bleed['edge'] => {
  const inline = sides.some((side) => INLINE_SIDES.includes(side))
  const block = sides.some((side) => BLOCK_SIDES.includes(side))
  if (inline && block) return 'both'
  return inline ? 'inline' : 'block'
}

export const spokenBleed = (insets: Insets, sides: readonly InsetSide[]): string =>
  sides.map((side) => `${String(Math.round(-insets[side]))}px past the ${side}`).join(' and ')

const readBleed = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly frame: Framed
}): readonly Hint[] => {
  const insets = readInsets(input.frame.node.box, input.node.box)
  const sides = bleedingSides(insets)
  if (sides.length === NOTHING) return []
  const to = input.frame.node === input.reading.design.root ? 'viewport' : 'container'
  const bleed: Bleed = {
    kind: 'bleed',
    target: input.target,
    design: input.design,
    frame: input.frame.ref,
    edge: readBleedEdge(sides),
    to,
    why: `the design runs past the ${sides.join(' and the ')} of the ${to === 'viewport' ? 'root frame' : 'frame'} it sits in, by a measure this finding does not repeat`,
  }
  return [bleed]
}

export const readHints = (reading: HintReading): readonly Hint[] => {
  const keys = keysOfTree(reading.design)
  const partnered = new Map(
    [...readPagePartners(reading.mapping)].flatMap(([key, partner]) => {
      const dom = reading.page.byKey[partner.page.key]
      const node = reading.design.byKey[key]
      if (dom === undefined || node === undefined) return []
      return [[key, {node, dom, ref: partner.page, design: partner.design}] as const]
    }),
  )
  const place = (node: FomNode): Placed | null => {
    const key = keys.get(node)
    const found = key === undefined ? undefined : partnered.get(key)
    return found === undefined ? null : {node: found.node, dom: found.dom}
  }
  const placedChildren = (node: FomNode): readonly Placed[] =>
    node.children.flatMap((child) => {
      const placed = place(child)
      return placed === null ? [] : [placed]
    })
  const parents = new Map<string, FomNode>()
  for (const node of Object.values(reading.design.byKey))
    for (const child of node.children) {
      const at = keys.get(child)
      if (at !== undefined) parents.set(at, node)
    }
  const framing = (node: FomNode): Framed | null => {
    const key = keys.get(node)
    const owner = key === undefined ? undefined : parents.get(key)
    if (owner === undefined || owner.clips === null) return null
    if (!owner.clips) return framing(owner)
    const at = keys.get(owner)
    const found = at === undefined ? undefined : partnered.get(at)
    return found === undefined ? null : {node: found.node, ref: found.ref}
  }
  const pageParents = readDomParents(reading.page)
  const held = readRegionKeys(reading.design, reading.region)
  const unset = readSetup({
    region: reading.region,
    held: held.size,
    paired: [...held].filter((key) => partnered.has(key)).length,
  })
  if (unset.length > NOTHING) return unset
  const hints = [...held].flatMap((key): readonly Hint[] => {
    const found = partnered.get(key)
    if (found === undefined) return []
    const {node, dom, ref: target, design} = found
    const layout = node.autoLayout
    const children = placedChildren(node)
    const style = reading.cssom?.byKey[dom.key] ?? null
    const typed = [
      ...readType({reading, target, design, node, style}),
      ...readPaint({reading, target, design, node, style}),
      ...readMedia({target, design, node, dom}),
      ...readStroke({reading, target, design, node, dom, style}),
      ...readRounded({reading, target, design, node, style}),
      ...readFixed({reading, target, design, node, parent: parents.get(key) ?? null, dom, style}),
      ...readGrowth({target, design, node, parent: parents.get(key) ?? null, style}),
      ...readEffect({reading, target, design, node, style}),
      ...readSays({target, design, node, dom, parents: pageParents}),
      ...readControl({target, design, node, dom}),
      ...readPaintedBy({reading, target, design, node, dom, style, parents: pageParents}),
      ...(node.reflow === null ? [] : readReflow({target, design, reflow: node.reflow, dom, style})),
    ]
    const container =
      layout === null
        ? []
        : [
            readFlow({target, design, layout}),
            ...readGap({
              reading,
              target,
              design,
              node,
              dom,
              layout,
              children,
              parentGap: parents.get(key)?.autoLayout?.gap ?? null,
              style,
            }),
            ...readPad({reading, target, design, node, dom, style, layout}),
          ]
    const owner = parents.get(key)
    const parent = owner === undefined ? null : place(owner)
    const frame = framing(node)
    const bleed = frame === null ? [] : readBleed({reading, target, design, node, frame})
    if (parent === null) return [...typed, ...container, ...bleed]
    return [
      ...typed,
      ...container,
      ...bleed,
      ...readFill({reading, target, design, node, dom, parent, style}),
      ...readAlign({target, design, node, dom, parent, siblings: placedChildren(parent.node)}),
    ]
  })
  const {unit} = reading
  const first = hints.find((hint) => 'target' in hint)
  const stated = partnered.get(reading.region.key)
  const root =
    stated === undefined
      ? first === undefined
        ? null
        : {target: first.target, design: first.design}
      : {target: stated.ref, design: stated.design}
  if (unit === null || root === null || !hints.some(countsFromTheUnit)) return hints
  return [declareUnit({unit, target: root.target, design: root.design}), ...hints]
}
