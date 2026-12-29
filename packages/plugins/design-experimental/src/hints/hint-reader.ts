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
  along,
  bleedingSides,
  BORDER_RADIUS,
  castShadow,
  childrenWithArea,
  cornerProperty,
  GAP_OF_AXIS,
  NOTHING_CAST,
  readArrangement,
  readBleedEdge,
  readGapSides,
  readInsets,
  readPageCorners,
  readTypeSize,
  SHADOW_PARTS,
  type PageShadow,
} from './declared-and-measured.js'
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
  BLEED_SIDE,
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
import {readStatedGrowth, sayGrowth, saysGrowth, statesAGrowthWord, type Growth, type GrowthWord} from './growth.js'
import type {Hint} from './hint.js'
import {ARRANGEMENTS, type Arrangement, type Reflow} from './reflow.js'
import {UNSTATED_SPREAD, type Effect, type Unstated} from './effect.js'
import type {Media} from './media.js'
import type {CornerRadius, Radius} from './radius.js'
import {
  FIXED_AXES,
  fillsTheSameLength,
  fixesTheAxis,
  readPaddingProperties,
  readPaddingThatReaches,
  reachesTheSameWay,
  sayASquare,
  sayNoNameForIt,
  sayOneAxisOnly,
  sayReach,
  statesASquare,
  statesTheAmount,
  type FixedAxis,
  type Reach,
  type SizeAxis,
  type Square,
} from './reach.js'
import {
  BORDER_COLOR,
  drawsItsEdgeAsAVector,
  borderWidthProperty,
  readBorderColour,
  readEdgeStyle,
  readVectorStroke,
  STROKE_PAINT,
  STROKE_WIDTH,
  type Stroke,
  type StrokeSide,
} from './stroke.js'
import {readDifference, type Text} from './text.js'
import type {Paint, Type, Typeface} from './type.js'
import {FONT_FAMILY, readDrawn, readFace, readRenderedFamily, readStatedTypeface} from './typeface.js'
import {
  FONT_SIZE,
  FONT_STYLE,
  FONT_WEIGHT,
  LETTER_SPACING,
  LINE_HEIGHT,
  readRenderedSlant,
  readStatedSlant,
  type Slant,
  readRenderedWeight,
  readStyleWeight,
  readTypeLength,
} from '../model/typography.js'
import type {DesignValue, Dialect, Resolved} from '../model/dialect.js'
import {readDesignFill, readPageFill, readSolidBinding, readSolidComponents} from '../model/fill.js'
import {paintProperty, readComponents, readLab, type Components, type FomPaint, type Surface} from '../model/paint.js'
import {scorePaint} from '../pairing/paint-agreement.js'
import {readWords} from '../model/rendered-text.js'
import {
  CORNERS,
  INSET_SIDES,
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
  readDomParents,
  UNSTATED,
  type Ancestry,
  type AutoLayout,
  type CssomNode,
  type DomNode,
  type FomEffect,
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
import type {Expressible, Unexpressible} from '../tools/expressible.js'
import type {Region} from '../tools/schemas.js'
import {readLengthPx} from '../model/length.js'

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

type Amounted = {readonly amount: Spaced} | {readonly escape: Escape}

const ABSENT: Absent = 'none'

const drawn = (amount: Spaced): amount is Amount => amount !== ABSENT && !countsAFittedBase(amount)

type Placed = {readonly node: FomNode; readonly dom: DomNode}

type Framed = {readonly node: FomNode; readonly ref: Ref}

const hugs = (boxes: readonly Box[]): Box | null => {
  const [first, ...rest] = boxes
  if (first === undefined) return null
  return rest.reduce((held, box) => {
    const x = Math.min(held.x, box.x)
    const y = Math.min(held.y, box.y)
    return {x, y, w: Math.max(held.x + held.w, box.x + box.w) - x, h: Math.max(held.y + held.h, box.y + box.h) - y}
  }, first)
}

type ImagePaint = Extract<FomPaint, {readonly layer: 'image'}>

const readImagePaint = (node: FomNode): ImagePaint | null =>
  node.fills.reduce<ImagePaint | null>((held, fill) => held ?? (fill.layer === 'image' ? fill : null), null)

const statesMedia = (node: FomNode): boolean => node.kind === 'image' || readImagePaint(node) !== null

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

const authoredFit = (resolved: Extract<Resolved, {tier: 'fitted'}>): string => {
  const {scale, counts, fittedBase} = resolved
  return scale === null
    ? authoredCount({name: PROPOSED_UNIT, multiple: counts})
    : authoredCount({name: scale.name, multiple: (counts * fittedBase) / scale.px})
}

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

const namedToken = (resolved: Resolved): Token | null => {
  if (resolved.tier === 'utility') {
    if (!written(resolved.className)) return null
    return 'color' in resolved ? {utility: resolved.className, color: resolved.color} : {utility: resolved.className}
  }
  if (resolved.tier !== 'token' || !written(resolved.authored)) return null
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
  if (resolved.tier === 'token' || resolved.tier === 'utility') return names(namedToken(resolved))
  if (resolved.tier === 'unit') {
    const {name} = resolved.declaration
    if (resolved.multiple === NOTHING) return null
    return names({token: name, as: authoredCount({name, multiple: resolved.multiple})})
  }
  if (resolved.tier === 'fitted') return {amount: {fitted: authoredFit(resolved)}}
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

const declareUnit = (input: {
  readonly unit: Unit
  readonly target: Ref
  readonly design: Ref
  readonly counted: boolean
}): Escape => {
  const {unit} = input
  const left = unit.residuals.length === NOTHING ? '' : `, and ${String(unit.residuals.length)} of them are not`
  const turns = input.counted
    ? `so every pad and gap below states its count of it as a multiple of ${PROPOSED_UNIT}, which nothing declares yet, and declaring ${PROPOSED_UNIT} once at the root, at the base the design's own spacings fit, is what turns those multiples into a name the project has`
    : `so a spacing of this region is a count of that base and nothing in the project names it, and declaring ${PROPOSED_UNIT} once at the root, at the base the design's own spacings fit, is what gives every count of it a name, whether or not this width read a pad or a gap to state one at`
  return escapes({
    target: input.target,
    design: input.design,
    property: PROPOSED_UNIT,
    why: `the design states ${unit.stated} spacings and ${unit.explained} of them are whole multiples of one base its own spacings fit${left}; that base is fitted from the design's own numbers and is no token either side names, ${turns}`,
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

const readGap = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly dom: DomNode
  readonly layout: AutoLayout
  readonly children: readonly Placed[]
  readonly unexpressible: Unexpressible[]
  readonly parentGap: number | null
  readonly style: CssomNode | null
}): readonly Hint[] => {
  const {reading, target, design, node, dom, layout, style} = input
  if (node.children.length < EDGES) return []
  const refuse = (reason: string): readonly Hint[] => {
    input.unexpressible.push({kind: 'gap', design, target, reason})
    return []
  }
  if (layout.gap === null) return refuse('the design states no gap')
  if (input.children.length < EDGES) return refuse('fewer than two children are paired with the page')
  const sides = readGapSides({node, dom, style, axis: layout.axis})
  if (sides === null) return refuse('the page gap could not be read for comparison with the design')
  if (Math.abs(sides.page - sides.design) <= lengthPx) return []
  const statesAGap = (amount: Spaced): readonly Hint[] => {
    const gap: Gap = {kind: 'gap', target, design, amount, axis: sides.axis}
    return [gap]
  }
  if (sides.design === NO_LENGTH) return statesAGap(ABSENT)
  const value = {property: GAP_OF_AXIS[sides.axis], px: sides.design}
  const amounted = askTheProject({reading, target, design, style, value, node})
  if (amounted === null)
    return refuse(`the gap differs and the project has no name for the design’s ${sides.design}px gap`)
  if ('amount' in amounted) return statesAGap(amounted.amount)
  const sharesItsParentsGap = input.parentGap !== null && Math.abs(input.parentGap - sides.design) <= lengthPx
  return sharesItsParentsGap ? statesAGap('equal') : [amounted.escape]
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

const readTypefaceDeparture = (input: {readonly node: FomNode; readonly style: CssomNode | null}): Typeface | null => {
  const states = readStatedTypeface(input.node.text?.typography.family, input.node.text?.typography.style)
  if (states === null) return null
  const stack = input.style?.properties[FONT_FAMILY]
  const asks = readRenderedFamily(stack)
  if (asks === null || stack === undefined) return null
  const draws = readDrawn(input.style?.face)
  const read: Typeface = {states, asks, draws}
  return readFace({stated: states, stack, asks, drawn: draws}).reads === 'drew' ? null : read
}

type StatedType = {readonly typeface: Typeface | null; readonly slant: Slant | null; readonly weight: string | null}

const readSlantDeparture = (input: {readonly node: FomNode; readonly style: CssomNode | null}): Slant | null => {
  const typography = input.node.text?.typography
  if (typography === undefined) return null
  const states = readStatedSlant({
    italic: typography.italic,
    style: readStatedTypeface(typography.family, typography.style)?.style ?? null,
  })
  const asks = readRenderedSlant(input.style?.properties[FONT_STYLE])
  if (states === null || asks === states) return null
  return states
}

const readWeightDeparture = (input: {readonly node: FomNode; readonly style: CssomNode | null}): string | null => {
  const typography = input.node.text?.typography
  if (typography === undefined) return null
  const states = typography.weight ?? readStyleWeight(readStatedTypeface(typography.family, typography.style)?.style)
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
  type.slant !== null ||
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
    slant: readSlantDeparture({node: input.node, style: input.style}),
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
    slant: faced.slant,
    weight: faced.weight,
    measure: null,
    lines: null,
    trim: null,
  }
  return statesType(type) ? [...departures, type] : departures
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
        box: input.node.box,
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
    const discriminates = !reachesTheSameWay({node: input.node, dom: input.dom, axis})
    if (!statesTheAmount(padding))
      return [
        {
          kind: 'reach',
          target: input.target,
          design: input.design,
          axis,
          pads: padding,
          discriminates,
          why: sayReach({axis, pads: padding, discriminates}),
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
        discriminates,
        why: sayReach({axis, pads, discriminates}),
      } satisfies Reach,
    ]
  })
}

const A_LENGTH_THE_DESIGNER_MAY_NEVER_HAVE_CHOSEN: GrowthWord = 'fixed'

const THE_RULE_A_RESPONSIVE_PAGE_STATES_INSTEAD: GrowthWord = 'fill'

const discriminatesTheGrowth = (input: {
  readonly node: FomNode
  readonly parent: FomNode | null
  readonly axis: FixedAxis
  readonly states: GrowthWord
  readonly builds: GrowthWord
}): boolean =>
  !(
    input.states === A_LENGTH_THE_DESIGNER_MAY_NEVER_HAVE_CHOSEN &&
    input.builds === THE_RULE_A_RESPONSIVE_PAGE_STATES_INSTEAD &&
    fillsTheSameLength({node: input.node, parent: input.parent, axis: input.axis})
  )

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
    const discriminates = discriminatesTheGrowth({
      node: input.node,
      parent: input.parent,
      axis: one,
      states,
      builds: built.growth,
    })
    const growth: Growth = {
      kind: 'growth',
      target: input.target,
      design: input.design,
      axis: one.axis,
      states,
      builds: built.growth,
      discriminates,
      authored: built.authored,
      why: sayGrowth({axis: one.axis, states, builds: built.growth, discriminates}),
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

type PaintTarget = Ask & {readonly node: FomNode}

const resolvePaint = (input: PaintTarget, value: Extract<DesignValue, {color: Components}>): Token | Escape | null => {
  const resolved = input.reading.resolver.resolve({
    value,
    dialect: input.reading.dialect,
    unit: input.reading.unit,
    element: input.style,
    named: namedByTheDesign(input.node, value.property),
  })
  if (resolved.tier === 'escape')
    return escapes({
      target: input.target,
      design: input.design,
      property: value.property,
      states: resolved.states,
      built: resolved.built,
      read: resolved.read,
      departure: resolved.departure,
      why: resolved.why,
    })
  const color = namedToken(resolved)
  return color !== null && statesNoRawLength(color) ? color : null
}

const readPaint = (input: PaintTarget): readonly Hint[] => {
  const fill = readDesignFill(input.node)
  if (fill === null) return []
  const built = readPageFill(input.style ?? undefined, fill.surface)
  if (built === null) return []
  const property = paintProperty(fill.surface)
  if (scorePaint({design: fill.color, page: built, surface: fill.surface, variable: fill.variable}) !== 'differs')
    return []
  const color = resolvePaint(input, {property, color: fill.color, renders: built, variable: fill.variable})
  if (color === null) return []
  if ('kind' in color) return [color]
  const paint: Paint = {
    kind: 'paint',
    target: input.target,
    design: input.design,
    stack: [{layer: 'solid', color}],
  }
  return [paint]
}

const EDGE: Surface = 'text-or-edge'

const BORDER_WIDTH = 'border-width'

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
  const painted = style.properties[borderWidthProperty(side)]
  return painted === undefined ? null : readLengthPx(painted)
}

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
    top: readBorderColour(style.properties, 'top'),
    right: readBorderColour(style.properties, 'right'),
    bottom: readBorderColour(style.properties, 'bottom'),
    left: readBorderColour(style.properties, 'left'),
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

const paintedEdges = (page: PageStroke): readonly string[] =>
  INSET_SIDES.flatMap((side) => {
    const painted = page.colours[side]
    return page.widths[side] > NO_LENGTH && painted !== null ? [painted] : []
  })

const strokeDepartsInKind = (input: {
  readonly target: Ref
  readonly design: Ref
  readonly stroke: FomStroke
  readonly edge: AskedEdge
  readonly layer: FomPaint['layer']
  readonly painted: string
}): Escape =>
  escapes({
    target: input.target,
    design: input.design,
    property: input.edge.colour,
    states: namedVariable(readSolidBinding(input.stroke.paints)),
    departure: {renders: input.painted, suspect: 'undecided'},
    why: `the design paints this stroke as a ${input.layer} and the page paints ${input.painted}, one flat colour on the edge, so the two depart in kind and no colour comparison stands in for that`,
  })

const unreadLayer = (paints: readonly FomPaint[]): FomPaint['layer'] | null => paints[NOTHING]?.layer ?? null

const strokePaintUnreadable = (input: {
  readonly target: Ref
  readonly design: Ref
  readonly stroke: FomStroke
  readonly edge: AskedEdge
  readonly page: PageStroke
}): readonly Escape[] => {
  const {target, design, stroke, edge} = input
  const layer = unreadLayer(stroke.paints)
  const [painted] = paintedEdges(input.page)
  if (layer === null || painted === undefined) return [strokeUnread({target, design, stroke, edge})]
  return [strokeDepartsInKind({target, design, stroke, edge, layer, painted})]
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

const readStroke = (
  input: PaintTarget & {readonly dom: DomNode; readonly edgeStyle: CssomNode | null},
): readonly Hint[] => {
  const {stroke} = input.node
  if (stroke === null) return []
  const edge = drawsItsEdgeAsAVector(input.dom.tag) ? VECTOR_EDGE : BORDERED_EDGE
  const unread = () => [strokeUnread({target: input.target, design: input.design, stroke, edge})]
  const page = readPageStroke({style: input.edgeStyle, tag: input.dom.tag})
  if (page === null) return unread()
  const colour = readSolidComponents(stroke.paints)
  if (colour === null) return strokePaintUnreadable({target: input.target, design: input.design, stroke, edge, page})
  const declared = input.edgeStyle === input.style ? input.style : null
  return readSolidStroke({...input, style: declared}, {stroke, page, colour, edge})
}

const readSolidStroke = (
  ask: PaintTarget,
  input: {
    readonly stroke: FomStroke
    readonly page: PageStroke
    readonly colour: Components
    readonly edge: AskedEdge
  },
): readonly Hint[] => {
  const {stroke, page, colour, edge} = input
  const variable = readSolidBinding(stroke.paints)
  const colours = paintedEdges(page)
  const differing = colours.find(
    (painted) => scorePaint({design: colour, page: painted, surface: EDGE, variable}) === 'differs',
  )
  const renders = differing ?? colours[NOTHING] ?? null
  const named = resolvePaint(ask, {property: BORDER_COLOR, color: colour, renders, variable})
  if (named === null) return []
  if ('kind' in named) return edge === BORDERED_EDGE && renders !== null ? [named] : []
  const weights = INSET_SIDES.some((side) => Math.abs(statedWeight(stroke, side) - page.widths[side]) > AUTHORED_PX)
  if (!weights && differing === undefined) return []
  return namedStroke(ask, {stroke, color: named})
}

const namedStroke = (ask: Ask, input: {readonly stroke: FomStroke; readonly color: Token}): readonly Hint[] => {
  const {stroke, color} = input
  const weight = asked(ask, {property: BORDER_WIDTH, px: stroke.weight})
  if (weight === null) return []
  if ('escape' in weight) return [weight.escape]
  if (!drawn(weight.amount)) return []
  const sides = askStrokeSides(ask, stroke)
  if ('escape' in sides) return [sides.escape]
  const hint: Stroke = {
    kind: 'stroke',
    target: ask.target,
    design: ask.design,
    align: stroke.align,
    weight: weight.amount,
    color,
    sides: sides.sides,
  }
  return [hint]
}

const NO_SHADOW = 'none'

const readShadows = (effects: readonly FomEffect[]): readonly FomShadow[] =>
  effects.flatMap((effect) => ('blur' in effect ? [effect] : []))

const INNER_SHADOW: FomShadow['layer'] = 'inner-shadow'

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
  return (
    scorePaint({
      design: readComponents(input.shadow.color),
      page: colour,
      surface: EDGE,
      variable: input.shadow.color.token,
    }) === 'differs'
  )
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
    why: `the ${BLEED_SIDE} runs past the ${sides.join(' and the ')} of the ${to === 'viewport' ? 'root frame' : 'frame'} it sits in, by a measure this finding does not repeat`,
  }
  return [bleed]
}

export const readHints = (reading: HintReading): Expressible => {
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
  const unexpressible: Unexpressible[] = []
  if (unset.length > NOTHING) return {hints: unset, unexpressible}
  const hints = [...held].flatMap((key): readonly Hint[] => {
    const found = partnered.get(key)
    if (found === undefined) return []
    const {node, dom, ref: target, design} = found
    const layout = node.autoLayout
    const children = placedChildren(node)
    const style = reading.cssom?.byKey[dom.key] ?? null
    const edgeStyle = readEdgeStyle(style, {node, tag: dom.tag})
    const typed = [
      ...readType({reading, target, design, node, style}),
      ...readPaint({reading, target, design, node, style}),
      ...readMedia({target, design, node, dom}),
      ...readStroke({reading, target, design, node, dom, style, edgeStyle}),
      ...readRounded({reading, target, design, node, style}),
      ...readFixed({reading, target, design, node, parent: parents.get(key) ?? null, dom, style}),
      ...readGrowth({target, design, node, parent: parents.get(key) ?? null, style}),
      ...readEffect({reading, target, design, node, style: edgeStyle}),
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
              unexpressible,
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
  const [shallowest] = [...held].flatMap((key) => {
    const found = partnered.get(key)
    return found === undefined ? [] : [found]
  })
  const at = partnered.get(reading.region.key) ?? shallowest
  if (unit === null || at === undefined || reading.dialect.scale !== null) return {hints, unexpressible}
  const declaration = declareUnit({unit, target: at.ref, design: at.design, counted: hints.some(countsFromTheUnit)})
  return {hints: [declaration, ...hints], unexpressible}
}
