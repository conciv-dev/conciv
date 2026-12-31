import {shareAt} from './stated-tree.js'
import type {Ref} from '../model/ref.js'
import type {Type} from '../hints/type.js'
import type {Hint} from '../hints/hint.js'
import type {Tree} from '../model/tree.js'
import type {Media} from '../hints/media.js'
import type {Effect} from '../hints/effect.js'
import type {Escape} from '../hints/escape.js'
import type {Spaced} from '../hints/amount.js'
import type {Region} from '../tools/schemas.js'
import {scoreLength} from './spacing-scorer.js'
import type {Machine} from '../model/machine.js'
import {GROWTH_WORDS} from '../hints/refused.js'
import {pageUnits} from '../pairing/canonical.js'
import {TEXT_PROPERTY} from '../model/rendered-text.js'
import {FIXED_AXES, type SizeAxis} from '../hints/reach.js'
import {type Outscored, readOutscored} from './outscored.js'
import {ARRANGEMENTS, type Reflow} from '../hints/reflow.js'
import type {Address, Delta, Stands} from '../model/check.js'
import type {Agreement, StatedTree} from '../model/stated.js'
import {BACKGROUND_COLOR, TEXT_COLOR} from '../model/paint.js'
import {readWidthTerms, sayWidthTerms} from './width-terms.js'
import {FILLED_SHARE_BAND, scoreShare} from './spacing-scorer.js'
import {type PaintedBy, readOwnPaint} from '../hints/painted-by.js'
import {type Growth, readBuiltGrowth, saysGrowth} from '../hints/growth.js'
import type {CssomNode, DomNode, FomNode, Measured} from '../model/nodes.js'
import {anchorsItsPair, type Edge, type EdgeRelation} from '../model/edge.js'
import {type Box, CORNERS, INSET_SIDES, type InsetSide} from '../model/geometry.js'
import {lengthFloor, MEASURED_BAND, MEASURED_TOLERANCES} from '../pairing/tolerances.js'
import {edgeStanding, type Standing, type StandingEntry, standsAt} from '../model/mapping.js'
import {type Control, pageCouldTake, readPageRole, ROLES_THE_PAGE_CAN_TAKE} from '../hints/control.js'
import {type FaceRead, FONT_FAMILY, readDrawn, readFace, readRenderedFamily} from '../hints/typeface.js'
import {type Bleed, type Fill, type Flow, FlowSchema, type Gap, type Pad, statesAnAmount} from '../hints/flow.js'
import {
  FONT_SIZE,
  FONT_STYLE,
  FONT_WEIGHT,
  LETTER_SPACING,
  LINE_HEIGHT,
  readRenderedSlant,
  readRenderedWeight,
} from '../model/typography.js'
import {
  BORDER_COLOR,
  borderColourProperty,
  borderWidthProperty,
  drawsItsEdgeAsAVector,
  readEdgeStyle,
  STROKE_PAINT,
  STROKE_WIDTH,
} from '../hints/stroke.js'
import {
  type BleedAxis,
  bleedingSides,
  BORDER_RADIUS,
  castShadow,
  cornerProperty,
  readArrangement,
  readBleedEdge,
  readInsets,
  spokenBleed,
} from '../hints/declared-and-measured.js'
import {
  type Agreements,
  agreementStatedAt,
  BORDER_PROPERTIES,
  BOX_SHADOW_PROPERTY,
  type DesignLength,
  designLengthAt,
  GAP_PROPERTY,
  keepsItsSmallestChild,
  lengthAt,
  type Lengths,
  padProperty,
  scoreAgreements,
  STATED_GAP,
} from './stated-tree.js'

export type DeltaInput = {
  readonly design: Tree<FomNode>
  readonly hints: readonly Hint[]
  readonly observed: readonly Measured[]
  readonly pairs: readonly Edge[]
  readonly region: Region
  readonly standings: readonly StandingEntry[]
  readonly stated: StatedTree
}

export type DeltaOutput = {readonly deltas: readonly Delta[]}

export type DeltaMachine = Machine<DeltaInput, DeltaOutput>

const {lengthPx, reportWhenExpectedByChanceBelow} = MEASURED_TOLERANCES

const {scored: scoredFrom} = MEASURED_BAND

const BOX_READINGS: readonly Hint['kind'][] = [
  'flow',
  'gap',
  'pad',
  'align',
  'bleed',
  'reflow',
  'reach',
  'square',
  'media',
]

type Asked = {
  readonly agreements: Agreements
  readonly stated: StatedTree
  readonly target: string
  readonly design: string
}

const agreedOn = (input: {readonly asked: Asked; readonly property: string}): Agreement =>
  agreementStatedAt({
    agreements: input.asked.agreements,
    stated: input.asked.stated,
    key: input.asked.target,
    property: input.property,
    design: input.asked.design,
  })

const readsTheElementsBox = (hint: Hint): boolean => BOX_READINGS.includes(hint.kind)

const A_PART_OF_ITS_PARTNER: EdgeRelation = 'part-of'

const NO_MORE_THAN_RELATED: EdgeRelation = 'related'

const A_COVER_JOIN_CARRIES_A_VERDICT_FROM = 0.5

const SETTLED: Standing['state'] = 'matched'

const settledPairs = (standings: readonly StandingEntry[]): ReadonlySet<string> => {
  const held = new Set<string>()
  for (const entry of standings) if (entry.standing.state === SETTLED) held.add(standsAt(entry.at))
  return held
}

type Boxes = {readonly design: Box; readonly page: Box}

const readPairBoxes = (input: {
  readonly pair: Edge
  readonly read: {readonly design: Tree<FomNode>; readonly observed: readonly Measured[]}
}): Boxes | null => {
  const design = input.read.design.byKey[input.pair.left.key]?.box
  const [page] = input.read.observed.flatMap((one) => {
    const box = one.dom.byKey[input.pair.right.key]?.box
    return box === undefined ? [] : [box]
  })
  return design === undefined || page === undefined ? null : {design, page}
}

const theSameBox = (boxes: Boxes): boolean =>
  Math.abs(boxes.page.w - boxes.design.w) <= lengthPx && Math.abs(boxes.page.h - boxes.design.h) <= lengthPx

const readsAnotherElement = (input: {readonly pair: Edge; readonly boxes: Boxes | null}): boolean =>
  !anchorsItsPair(input.pair) &&
  input.pair.relation === A_PART_OF_ITS_PARTNER &&
  input.pair.margin < A_COVER_JOIN_CARRIES_A_VERDICT_FROM &&
  input.boxes !== null &&
  !theSameBox(input.boxes)

const holdsOnBothAxes = (input: {readonly outer: Box; readonly inner: Box}): boolean =>
  input.outer.w - input.inner.w > lengthPx && input.outer.h - input.inner.h > lengthPx

const tookAnotherSizeOfThing = (boxes: Boxes | null): boolean =>
  boxes !== null &&
  (holdsOnBothAxes({outer: boxes.page, inner: boxes.design}) ||
    holdsOnBothAxes({outer: boxes.design, inner: boxes.page}))

const SHARES_IT_WITH_NOBODY = 1

const sharesItsCover = (input: {
  readonly pair: Edge
  readonly seating: ReadonlyMap<string, ReadonlySet<string>>
}): number =>
  input.pair.cover === undefined
    ? SHARES_IT_WITH_NOBODY
    : (input.seating.get(namedBy({target: input.pair.right.key, design: input.pair.cover.id}))?.size ??
      SHARES_IT_WITH_NOBODY)

const standsOn = (input: {
  readonly pair: Edge
  readonly hint: Hint
  readonly shared: number
  readonly outscored: Outscored | null
  readonly doubt: {readonly settled: ReadonlySet<string>; readonly boxes: Boxes | null}
}): Stands => {
  if (input.outscored !== null) return 'outscored'
  if (input.pair.confidence < scoredFrom) return 'unconfident'
  if (input.shared > SHARES_IT_WITH_NOBODY) return 'covered'
  if (readsAnotherElement({pair: input.pair, boxes: input.doubt.boxes})) return 'covered'
  if (input.pair.relation === NO_MORE_THAN_RELATED) return 'tentative'
  const settled = input.doubt.settled.has(standsAt(edgeStanding(input.pair)))
  if (!settled && tookAnotherSizeOfThing(input.doubt.boxes)) return 'tentative'
  if (!readsTheElementsBox(input.hint)) return 'confident'
  return anchorsItsPair(input.pair) ? 'confident' : 'unconfident'
}

const CONFIDENT: Stands = 'confident'

const ONE = 1

const NOTHING = 0

const NO_DELTAS: readonly Delta[] = []

const NO_PAIRS: readonly Edge[] = []

const namedBy = (input: {readonly target: string; readonly design: string}): string =>
  `${input.target}\u0000${input.design}`

type Units = {
  readonly measured: ReadonlySet<string>
  readonly of: ReadonlyMap<string, string>
  readonly holds: ReadonlyMap<string, readonly string[]>
}

const readUnits = (observed: readonly Measured[]): Units => {
  const measured = new Set<string>()
  const of = new Map<string, string>()
  const holds = new Map<string, readonly string[]>()
  for (const reading of observed) {
    for (const key of Object.keys(reading.dom.byKey)) measured.add(key)
    for (const absorbed of pageUnits(reading.dom)) {
      if (of.has(absorbed.member)) continue
      of.set(absorbed.member, absorbed.unit)
      holds.set(absorbed.unit, [...(holds.get(absorbed.unit) ?? []), absorbed.member])
    }
  }
  return {measured, of, holds}
}

const NO_MEMBERS: readonly string[] = []

const readAddress = (input: {readonly node: Ref; readonly units: Units}): Address => {
  const {node, units} = input
  if (!units.measured.has(node.key)) return {names: 'unread', node}
  const unit = units.of.get(node.key)
  if (unit === undefined) return {names: 'node', node}
  return {
    names: 'unit',
    node,
    unit: {model: node.model, key: unit},
    members: (units.holds.get(unit) ?? NO_MEMBERS).map((key): Ref => ({model: node.model, key})),
  }
}

const BOTH_EDGES = 2

const GROUPINGS = 2

type Outcome = {
  readonly verdict: Delta['honoured']
  readonly observed: string | null
  readonly statedPx?: number
  readonly alternatives: number
}

const ABSENT: Outcome = {verdict: 'advisory', observed: null, alternatives: ONE}

const RANK: Readonly<Record<Delta['honoured'], number>> = {honoured: 0, advisory: 1, violated: 2}

const FAMILY: Readonly<Record<string, readonly string[]>> = {
  'column-gap': ['gap', 'column-gap'],
  'row-gap': ['gap', 'row-gap'],
  'padding-top': ['padding', 'padding-block', 'padding-block-start', 'padding-top'],
  'padding-right': ['padding', 'padding-inline', 'padding-inline-end', 'padding-right'],
  'padding-bottom': ['padding', 'padding-block', 'padding-block-end', 'padding-bottom'],
  'padding-left': ['padding', 'padding-inline', 'padding-inline-start', 'padding-left'],
  ...Object.fromEntries(CORNERS.map((corner) => [cornerProperty(corner), [BORDER_RADIUS, cornerProperty(corner)]])),
}

const FLOWS: readonly string[] = ['display', 'flex-direction', 'flex-wrap', 'align-items', 'justify-content']

const FLEX_DISPLAYS: readonly string[] = ['flex', 'inline-flex']

const COLUMNS: readonly string[] = ['block', 'flow-root', 'list-item']

const PIXELS = /^(-?\d+(?:\.\d+)?)px$/u

const declares = (style: CssomNode, properties: readonly string[]): boolean =>
  style.declarations.some((declaration) => properties.includes(declaration.property))

const readPixels = (value: string | undefined): number | null => {
  const found = value === undefined ? null : PIXELS.exec(value)
  const read = found?.[1]
  return read === undefined ? null : Number.parseFloat(read)
}

type FlowPart = Exclude<keyof Flow, 'kind' | 'target' | 'design'>

type PageFlow = {readonly [Part in FlowPart]?: Flow[Part] | undefined}

const FLOW_PARTS: readonly FlowPart[] = ['axis', 'wrap', 'align', 'justify']

const DIRECTIONS: Readonly<Record<string, Flow['axis']>> = {
  row: 'row',
  'row-reverse': 'row',
  column: 'column',
  'column-reverse': 'column',
}

const WRAPS: Readonly<Record<string, Flow['wrap']>> = {
  nowrap: 'none',
  wrap: 'at-child-min',
  'wrap-reverse': 'at-child-min',
}

const POSITIONS: Readonly<Record<string, Flow['align'] & Flow['justify']>> = {
  start: 'start',
  'flex-start': 'start',
  center: 'center',
  end: 'end',
  'flex-end': 'end',
}

const ALIGNS: Readonly<Record<string, Flow['align']>> = {
  ...POSITIONS,
  normal: 'stretch',
  stretch: 'stretch',
  baseline: 'baseline',
  'first baseline': 'baseline',
}

const JUSTIFIES: Readonly<Record<string, Flow['justify']>> = {
  ...POSITIONS,
  normal: 'start',
  stretch: 'start',
  'space-between': 'between',
  'space-around': 'around',
}

const readFlow = (style: CssomNode): PageFlow => {
  if (!declares(style, FLOWS)) return {}
  const {properties} = style
  const display = properties['display'] ?? ''
  if (COLUMNS.includes(display)) return {axis: 'column'}
  if (!FLEX_DISPLAYS.includes(display)) return {}
  return {
    axis: DIRECTIONS[properties['flex-direction'] ?? ''],
    wrap: WRAPS[properties['flex-wrap'] ?? ''],
    align: ALIGNS[properties['align-items'] ?? ''],
    justify: JUSTIFIES[properties['justify-content'] ?? ''],
  }
}

const scoreFlow = (hint: Flow, style: CssomNode): Outcome => {
  const page = readFlow(style)
  const observed = FLOW_PARTS.map((part) => `${part}=${page[part] ?? 'unread'}`).join(', ')
  const read = FLOW_PARTS.filter((part) => page[part] !== undefined)
  const differences = read.filter((part) => page[part] !== hint[part])
  const violated = differences.length > NOTHING
  const evidence = violated ? differences : read
  const alternatives = evidence.reduce((count, part) => count * FlowSchema.shape[part].options.length, ONE)
  const verdict = violated ? 'violated' : read.length === FLOW_PARTS.length ? 'honoured' : 'advisory'
  return {verdict, observed, alternatives}
}

const scoreReflow = (input: {
  readonly hint: Reflow
  readonly reading: {readonly dom: DomNode; readonly style: CssomNode}
  readonly keeps: boolean
}): Outcome => {
  const arranges = readArrangement({dom: input.reading.dom, style: input.reading.style})
  if (arranges === null) return ABSENT
  if (input.keeps) return {verdict: 'advisory', observed: arranges, alternatives: ONE}
  return {
    verdict: arranges === input.hint.becomes ? 'honoured' : 'violated',
    observed: arranges,
    alternatives: ARRANGEMENTS.length,
  }
}

const PAINTS_ITSELF_OR_NOT = 2

const ONE_MORE_FOR_GENERIC = 1

const scoreControl = (hint: Control, dom: DomNode): Outcome => {
  const role = readPageRole(dom)
  if (!pageCouldTake({role: hint.role, dom})) return {verdict: 'advisory', observed: role, alternatives: ONE}
  return {
    verdict: role === hint.role ? 'honoured' : 'violated',
    observed: role,
    alternatives: ROLES_THE_PAGE_CAN_TAKE.length + ONE_MORE_FOR_GENERIC,
  }
}

const scorePaintedBy = (hint: PaintedBy, style: CssomNode): Outcome => {
  const own = readOwnPaint(style)
  if (own === 'unread') return ABSENT
  return {
    verdict: own === 'painted' ? 'honoured' : 'advisory',
    observed: `${style.properties[BACKGROUND_COLOR] ?? 'nothing'} on ${hint.target.key}, painted by ${hint.parent.key} ${String(hint.layer)} above`,
    alternatives: PAINTS_ITSELF_OR_NOT,
  }
}
const OBJECT_FIT = 'object-fit'

const OBJECT_FITS = 3

const MEDIA_PROPERTIES: readonly string[] = [OBJECT_FIT]

const scoreMedia = (hint: Media, style: CssomNode): Outcome => {
  if (hint.fit === null || !declares(style, MEDIA_PROPERTIES)) return ABSENT
  const observed = style.properties[OBJECT_FIT]
  if (observed === undefined) return ABSENT
  return {verdict: observed === hint.fit ? 'honoured' : 'violated', observed, alternatives: OBJECT_FITS}
}

const runsPastTheSameAxis = (stated: BleedAxis, observed: BleedAxis): boolean =>
  stated === 'both' || observed === 'both' || stated === observed

const bandsAcross = (extent: number): number => Math.max(ONE, Math.round(extent / (BOTH_EDGES * lengthPx)))

const A_WHOLE_SHARE = 1

const A_WHOLE_SHARE_IN_PERCENT = 100

const SHARE_BANDS = Math.max(ONE, Math.round(A_WHOLE_SHARE / (BOTH_EDGES * FILLED_SHARE_BAND)))

const FILLS_WHAT_IS_LEFT: Fill['share'] = 'remaining'

const sayShare = (share: number): string =>
  `${String(Math.round(share * A_WHOLE_SHARE_IN_PERCENT))}% of its parent along the axis it is laid out on`

const filled = (input: {readonly hint: Fill; readonly asked: Asked}): Outcome => {
  if (input.hint.share !== FILLS_WHAT_IS_LEFT) return ABSENT
  const shares = shareAt({stated: input.asked.stated, key: input.asked.target, design: input.asked.design})
  if (shares === null) return ABSENT
  return {verdict: VERDICTS[scoreShare(shares)], observed: sayShare(shares.page), alternatives: SHARE_BANDS}
}

const grown = (input: {readonly hint: Growth; readonly style: CssomNode}): Outcome => {
  const built = readBuiltGrowth({style: input.style, axis: input.hint.axis})
  if (built === null) return ABSENT
  const observed = `a ${input.hint.axis} that ${saysGrowth[built.growth]}`
  if (built.growth === input.hint.states) return {verdict: 'honoured', observed, alternatives: GROWTH_WORDS.length}
  return input.hint.discriminates
    ? {verdict: 'violated', observed, alternatives: GROWTH_WORDS.length}
    : {verdict: 'advisory', observed, alternatives: ONE}
}

const scoreBleed = (input: {
  readonly hint: Bleed
  readonly dom: DomNode
  readonly tree: Tree<DomNode>
  readonly extent: number
}): Outcome => {
  const frame = input.tree.byKey[input.hint.frame.key]
  if (frame === undefined) return ABSENT
  const insets = readInsets(frame.box, input.dom.box)
  const sides = bleedingSides(insets)
  const alternatives = bandsAcross(input.extent)
  if (sides.length === NOTHING) return {verdict: 'violated', observed: 'inside the box it is laid out in', alternatives}
  return {
    verdict: runsPastTheSameAxis(readBleedEdge(input.hint.sides), readBleedEdge(sides)) ? 'honoured' : 'violated',
    observed: spokenBleed(insets, sides),
    alternatives,
  }
}

const readFamilyPixels = (style: CssomNode, properties: readonly string[]): number | null =>
  properties.reduce<number | null>((held, property) => readPixels(style.properties[property]) ?? held, null)

const DESIGN_FAMILY: Readonly<Record<string, readonly string[]>> = {
  'column-gap': [STATED_GAP, GAP_PROPERTY],
  'row-gap': [STATED_GAP, GAP_PROPERTY],
  [GAP_PROPERTY]: [STATED_GAP],
  [BORDER_RADIUS]: CORNERS.map(cornerProperty),
  'border-width': INSET_SIDES.map(borderWidthProperty),
}

const statedDesignLength = (input: {readonly asked: Asked; readonly property: string}): DesignLength | null =>
  [input.property, ...(DESIGN_FAMILY[input.property] ?? [])].reduce<DesignLength | null>(
    (held, property) =>
      held ??
      designLengthAt({
        stated: input.asked.stated,
        key: input.asked.target,
        property,
        design: input.asked.design,
      }),
    null,
  )

const scoreEscape = (input: {
  readonly hint: Escape
  readonly reading: {readonly style: CssomNode; readonly extent: number}
  readonly asked: Asked
}): Outcome => {
  const {hint, reading} = input
  if (hint.property === BORDER_COLOR) return paintedBorder({asked: input.asked, style: reading.style})
  const family = FAMILY[hint.property] ?? [hint.property]
  if (!declares(reading.style, family)) return ABSENT
  const px = readFamilyPixels(reading.style, family)
  if (px === null) return ABSENT
  const design = statedDesignLength({asked: input.asked, property: hint.property})
  if (design === null) return {verdict: 'advisory', observed: `${px}px`, alternatives: ONE}
  return {
    verdict: Math.abs(px - design.px) <= lengthFloor(design.read) ? 'honoured' : 'violated',
    statedPx: design.px,
    observed: `${px}px`,
    alternatives: bandsAcross(reading.extent),
  }
}

const GAP_PROPERTIES: Readonly<Record<Gap['axis'], readonly string[]>> = {
  row: ['column-gap', 'gap'],
  column: ['row-gap', 'gap'],
  both: ['gap', 'row-gap', 'column-gap'],
}

const PAD_PROPERTIES: readonly string[] = ['padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left']

const padFamily = (side: InsetSide): readonly string[] =>
  (FAMILY[padProperty(side)] ?? [padProperty(side)]).toReversed()

const RADIUS_PROPERTIES: readonly string[] = [BORDER_RADIUS, ...CORNERS.map(cornerProperty)]

const FONT_SHORTHAND = 'font'

const TYPE_PROPERTIES: readonly string[] = [FONT_SIZE, LINE_HEIGHT, LETTER_SPACING, FONT_SHORTHAND]

const TYPEFACE_PROPERTIES: readonly string[] = [FONT_FAMILY, FONT_SHORTHAND]

const WEIGHT_PROPERTIES: readonly string[] = [FONT_WEIGHT, FONT_SHORTHAND]

const SLANT_PROPERTIES: readonly string[] = [FONT_STYLE, FONT_SHORTHAND]

const WEIGHT_STEPS = 9

const PAINT_PROPERTIES: readonly string[] = [BACKGROUND_COLOR, TEXT_COLOR]

const WITHIN_OR_BEYOND_TOLERANCE = 2

const SAME_WORDS_OR_NOT = 2

const observedIn = (style: CssomNode, properties: readonly string[]): string | null =>
  properties.map((property) => style.properties[property]).find((value) => value !== undefined) ?? null

const unscored = (style: CssomNode, properties: readonly string[]): Outcome => ({
  verdict: 'advisory',
  observed: observedIn(style, properties),
  alternatives: ONE,
})

const PUSHES_ITSELF_OR_NOT = 2

const MARGIN_PROPERTIES: readonly string[] = [
  'margin-inline-start',
  'margin-inline-end',
  'margin-left',
  'margin-right',
  'margin-top',
  'margin-bottom',
]

const PUSHES_NOTHING = 'the page pushes it nowhere'

const pushed = (style: CssomNode): Outcome => ({
  verdict: 'violated',
  observed: observedIn(style, MARGIN_PROPERTIES) ?? PUSHES_NOTHING,
  alternatives: PUSHES_ITSELF_OR_NOT,
})

const VERDICTS: Readonly<Record<Agreement, Delta['honoured']>> = {
  agrees: 'honoured',
  differs: 'violated',
  unstated: 'advisory',
}

const grouping = (input: {
  readonly agreement: Agreement
  readonly style: CssomNode
  readonly properties: readonly string[]
}): Outcome => ({
  verdict: VERDICTS[input.agreement],
  observed: observedIn(input.style, input.properties),
  alternatives: input.agreement === 'unstated' ? ONE : GROUPINGS,
})

const namedLength = (amount: Spaced, lengths: Lengths): number | null => {
  if (amount === 'none') return NOTHING
  return typeof amount === 'string' ? null : lengths.design
}

const spaced = (input: {
  readonly amount: Spaced
  readonly agreement: Agreement
  readonly lengths: Lengths | null
  readonly style: CssomNode
  readonly properties: readonly string[]
  readonly extent: number
}): Outcome => {
  const {lengths} = input
  const named = lengths === null ? null : namedLength(input.amount, lengths)
  if (lengths === null || named === null)
    return grouping({agreement: input.agreement, style: input.style, properties: input.properties})
  return {
    verdict: VERDICTS[scoreLength({design: named, page: lengths.page, read: lengths.read})],
    observed: observedIn(input.style, input.properties),
    alternatives: bandsAcross(input.extent),
  }
}

const sized = (input: {
  readonly agreement: Agreement
  readonly style: CssomNode
  readonly extent: number
  readonly property: string
}): Outcome => ({
  verdict: VERDICTS[input.agreement],
  observed: observedIn(input.style, [input.property, FONT_SHORTHAND]),
  alternatives: input.agreement === 'unstated' ? ONE : bandsAcross(input.extent),
})

const glyphRun = (dom: DomNode): number | null => {
  const boxes = dom.textBoxes ?? []
  return boxes.length === NOTHING ? null : Math.max(...boxes.map((box) => box.w))
}

const sayGlyphRun = (input: {readonly family: string; readonly stated: number; readonly drew: number}): string =>
  `the page names ${input.family} and this browser supplies it, and the glyphs it draws here occupy ${String(input.drew)}px across where the design states ${String(input.stated)}px for the same text: a face drawing the text to another width is not the face the design states drawing it, so which face drew here is not established by the name alone`

const drewTheStatedRun = (input: {
  readonly family: string
  readonly node: FomNode | null
  readonly dom: DomNode
}): string | null => {
  const ink = input.node?.ink ?? null
  const drew = glyphRun(input.dom)
  if (ink === null || drew === null || input.node?.text === null) return null
  const apart = Math.max(MEASURED_TOLERANCES.lengthPx, ink.w * FILLED_SHARE_BAND)
  return Math.abs(ink.w - drew) <= apart ? null : sayGlyphRun({family: input.family, stated: ink.w, drew})
}

const FACE_VERDICTS: Readonly<Record<FaceRead, Delta['honoured']>> = {
  drew: 'honoured',
  'drew-another': 'violated',
  unestablished: 'advisory',
}

const typefaced = (input: {
  readonly hint: Type
  readonly style: CssomNode
  readonly node: FomNode | null
  readonly dom: DomNode
}): Outcome => {
  const {typeface} = input.hint
  const stack = input.style.properties[FONT_FAMILY]
  const asks = readRenderedFamily(stack)
  if (typeface === null || asks === null || stack === undefined) return unscored(input.style, TYPEFACE_PROPERTIES)
  const stated = typeface.states
  const read = readFace({stated, stack, asks, drawn: readDrawn(input.style.face)})
  if (read.reads !== 'drew')
    return {
      verdict: FACE_VERDICTS[read.reads],
      observed: read.says,
      alternatives: read.reads === 'drew-another' ? SAME_WORDS_OR_NOT : ONE,
    }
  const apart = drewTheStatedRun({family: read.says, node: input.node, dom: input.dom})
  return apart === null
    ? {verdict: 'honoured', observed: read.says, alternatives: SAME_WORDS_OR_NOT}
    : {verdict: 'advisory', observed: apart, alternatives: ONE}
}

const NEVER_READ_THE_SLANT =
  'the page reply carries no font-style for this node, so whether the page draws the slant the design states was never read here'

const slanted = (input: {readonly hint: Type; readonly style: CssomNode}): Outcome => {
  const {slant} = input.hint
  if (slant === null) return unscored(input.style, SLANT_PROPERTIES)
  const asks = readRenderedSlant(input.style.properties[FONT_STYLE])
  if (asks === null) return {verdict: 'advisory', observed: NEVER_READ_THE_SLANT, alternatives: ONE}
  return {
    verdict: asks === slant ? 'honoured' : 'violated',
    observed: observedIn(input.style, SLANT_PROPERTIES),
    alternatives: SAME_WORDS_OR_NOT,
  }
}

const weighted = (input: {readonly hint: Type; readonly style: CssomNode}): Outcome => {
  const {weight} = input.hint
  const asks = readRenderedWeight(input.style.properties[FONT_WEIGHT])
  if (weight === null || asks === null) return unscored(input.style, WEIGHT_PROPERTIES)
  return {
    verdict: asks === Number(weight) ? 'honoured' : 'violated',
    observed: observedIn(input.style, WEIGHT_PROPERTIES),
    alternatives: WEIGHT_STEPS,
  }
}

const scoredType = (input: {
  readonly hint: Type
  readonly asked: Asked
  readonly style: CssomNode
  readonly node: FomNode | null
  readonly dom: DomNode
  readonly extent: number
}): Outcome => {
  const {hint} = input
  const named: readonly (readonly [Type['token'], string])[] = [
    [hint.token, FONT_SIZE],
    [hint.leading, LINE_HEIGHT],
    [hint.tracking, LETTER_SPACING],
  ]
  const steps = named.flatMap(([token, property]): readonly Outcome[] =>
    token === null
      ? []
      : [
          sized({
            agreement: agreedOn({asked: input.asked, property}),
            style: input.style,
            extent: input.extent,
            property,
          }),
        ],
  )
  const face = hint.typeface === null ? [] : [typefaced({hint, style: input.style, node: input.node, dom: input.dom})]
  const lean = hint.slant === null ? [] : [slanted({hint, style: input.style})]
  const heft = hint.weight === null ? [] : [weighted({hint, style: input.style})]
  const scored = [...steps, ...face, ...lean, ...heft]
  return scored.length === NOTHING ? unscored(input.style, TYPE_PROPERTIES) : worst(scored)
}

const painted = (input: {readonly asked: Asked; readonly style: CssomNode}): Outcome => {
  const stated = PAINT_PROPERTIES.map((property) => ({
    property,
    agreement: agreedOn({asked: input.asked, property}),
  })).find((one) => one.agreement !== 'unstated')
  if (stated === undefined) return unscored(input.style, PAINT_PROPERTIES)
  return {
    verdict: VERDICTS[stated.agreement],
    observed: input.style.properties[stated.property] ?? null,
    alternatives: WITHIN_OR_BEYOND_TOLERANCE,
  }
}

const paintedBorder = (input: {readonly asked: Asked; readonly style: CssomNode}): Outcome =>
  worst(
    INSET_SIDES.flatMap((side) => {
      const property = borderColourProperty(side)
      const agreement = agreedOn({asked: input.asked, property})
      if (agreement === 'unstated') return []
      return [grouping({agreement, style: input.style, properties: [property, BORDER_COLOR]})]
    }),
  )

const said = (input: {readonly agreement: Agreement; readonly renders: string | null}): Outcome => ({
  verdict: VERDICTS[input.agreement],
  observed: input.renders,
  alternatives: input.agreement === 'unstated' ? ONE : SAME_WORDS_OR_NOT,
})

const worst = (outcomes: readonly Outcome[]): Outcome => {
  const [first, ...rest] = outcomes
  if (first === undefined) return ABSENT
  return rest.reduce((held, one) => (RANK[one.verdict] > RANK[held.verdict] ? one : held), first)
}

const SHADOW_PROPERTIES: readonly string[] = [BOX_SHADOW_PROPERTY]

type Layer = Effect['layers'][number]['layer']

const PAINTS_INSIDE: Layer = 'inner-shadow'

const CAST_LAYERS: readonly Layer[] = ['drop-shadow', PAINTS_INSIDE]

const SAME_SIDE_OR_NOT = 2

const statedSide = (hint: Effect): boolean | null => {
  const [shadow] = hint.layers.filter((one) => CAST_LAYERS.includes(one.layer))
  return shadow === undefined ? null : shadow.layer === PAINTS_INSIDE
}

const builtSide = (style: CssomNode): boolean | null => {
  const value = style.properties[BOX_SHADOW_PROPERTY]
  if (value === undefined) return null
  return castShadow(value)?.inset ?? null
}

const saysSide = (inside: boolean): string => (inside ? 'inside the element' : 'outside the element')

const cast = (input: {readonly hint: Effect; readonly asked: Asked; readonly style: CssomNode}): Outcome => {
  const grouped = grouping({
    agreement: agreedOn({asked: input.asked, property: BOX_SHADOW_PROPERTY}),
    style: input.style,
    properties: SHADOW_PROPERTIES,
  })
  const stated = statedSide(input.hint)
  const built = builtSide(input.style)
  if (stated === null || built === null || stated === built) return grouped
  return worst([
    grouped,
    {
      verdict: 'violated',
      observed: `a shadow the page casts ${saysSide(built)} where the design states one cast ${saysSide(stated)}: ${
        observedIn(input.style, SHADOW_PROPERTIES) ?? BOX_SHADOW_PROPERTY
      }`,
      alternatives: SAME_SIDE_OR_NOT,
    },
  ])
}

const VECTOR_STROKE_PROPERTIES: readonly string[] = [STROKE_WIDTH, STROKE_PAINT]

const strokeProperties = (tag: string): readonly string[] =>
  drawsItsEdgeAsAVector(tag) ? VECTOR_STROKE_PROPERTIES : BORDER_PROPERTIES

const drawnEdges = (input: {
  readonly asked: Asked
  readonly style: CssomNode
  readonly properties: readonly string[]
}): Outcome =>
  worst(
    input.properties.map((property) =>
      grouping({
        agreement: agreedOn({asked: input.asked, property}),
        style: input.style,
        properties: [property],
      }),
    ),
  )

const UNSTATED: Agreement = 'unstated'

const roundedCorners = (input: {
  readonly asked: Asked
  readonly style: CssomNode
  readonly extent: number
}): Outcome => {
  const corners = CORNERS.flatMap((corner): readonly Outcome[] => {
    const property = cornerProperty(corner)
    const agreement = agreedOn({asked: input.asked, property})
    if (agreement === UNSTATED) return []
    return [
      {
        verdict: VERDICTS[agreement],
        observed: observedIn(input.style, [property, BORDER_RADIUS]),
        alternatives: bandsAcross(input.extent),
      },
    ]
  })
  return corners.length === NOTHING ? unscored(input.style, RADIUS_PROPERTIES) : worst(corners)
}

const CLAMPS: Readonly<Record<SizeAxis, readonly string[]>> = {
  width: ['min-width', 'max-width'],
  height: ['min-height', 'max-height'],
}

const SIZE_AXES: readonly string[] = FIXED_AXES.map((one) => one.axis)

const axisNamed = (property: string): SizeAxis | null => FIXED_AXES.find((one) => one.axis === property)?.axis ?? null

const SIZE_PROPERTIES: readonly string[] = [...SIZE_AXES, ...Object.values(CLAMPS).flat()]

const clampedBy = (style: CssomNode, axis: SizeAxis): string => {
  const held = CLAMPS[axis].filter((property) => style.properties[property] !== undefined)
  return held.length === NOTHING
    ? ''
    : `, and the page holds that length with ${held.join(' and ')}, whose value is a length this reader hands over to nobody`
}

const BELONGS_TO_A_CHILD: Delta['honoured'] = 'advisory'

const sayUnreadTerms = (style: CssomNode): string => {
  const declared = SIZE_PROPERTIES.filter((property) => style.properties[property] !== undefined)
  return declared.length === NOTHING
    ? 'the page states no size property on this node at all, and this reading takes no length apart for it'
    : `the page states ${declared.join(', ')} on this node, whose values are lengths this reader hands over to nobody`
}

const laidOut = (input: {
  readonly asked: Asked
  readonly style: CssomNode
  readonly dom: DomNode
  readonly node: FomNode | null
  readonly paired: ReadonlyMap<string, string>
  readonly axes: readonly SizeAxis[]
  readonly extent: number
}): Outcome => {
  const {node} = input
  const read = input.axes.map((axis): Outcome => {
    const agreement = agreedOn({asked: input.asked, property: axis})
    const alternatives = agreement === UNSTATED ? ONE : bandsAcross(input.extent)
    if (node === null)
      return {
        verdict: VERDICTS[agreement],
        observed: `the design node this stands at was not read back from the design tree, so the terms its ${axis} is a sum of were not taken apart here: ${sayUnreadTerms(input.style)}`,
        alternatives,
      }
    const terms = readWidthTerms({node, dom: input.dom, axis, paired: input.paired})
    return {
      verdict: terms.answers === 'a-child' ? BELONGS_TO_A_CHILD : VERDICTS[agreement],
      observed: `${sayWidthTerms(terms)}${clampedBy(input.style, axis)}`,
      alternatives,
    }
  })
  return read.length === NOTHING
    ? {verdict: 'advisory', observed: sayUnreadTerms(input.style), alternatives: ONE}
    : worst(read)
}

const TELLS_THE_TWO_SIDES_APART_NOWHERE: Delta['honoured'] = 'advisory'

const STOOD_BEHIND: Delta['honoured'] = 'violated'

const apartNowhere = (input: {readonly hint: Hint; readonly outcome: Outcome}): Outcome =>
  input.hint.kind === 'reach' && !input.hint.discriminates && input.outcome.verdict === STOOD_BEHIND
    ? {...input.outcome, verdict: TELLS_THE_TWO_SIDES_APART_NOWHERE, alternatives: ONE}
    : input.outcome

const BOTH_AXES: readonly SizeAxis[] = FIXED_AXES.map((one) => one.axis)

const axesReadAgainstTheBox = (hint: Hint): readonly SizeAxis[] | null => {
  if (hint.kind === 'reach') return [hint.axis]
  if (hint.kind === 'square') return BOTH_AXES
  if (hint.kind !== 'escape' || PAINT_PROPERTIES.includes(hint.property)) return null
  const axis = axisNamed(hint.property)
  return axis === null ? null : [axis]
}

const padSides = (input: {
  readonly hint: Pad
  readonly asked: Asked
  readonly style: CssomNode
  readonly extent: number
}): readonly Outcome[] =>
  INSET_SIDES.flatMap((side): readonly Outcome[] => {
    const amount = input.hint[side]
    if (!statesAnAmount(amount)) return []
    const property = padProperty(side)
    return [
      spaced({
        amount,
        agreement: agreedOn({asked: input.asked, property}),
        lengths: lengthAt({
          stated: input.asked.stated,
          key: input.asked.target,
          property,
          design: input.asked.design,
        }),
        style: input.style,
        properties: padFamily(side),
        extent: input.extent,
      }),
    ]
  })

type Scoring = {
  readonly hint: Hint
  readonly asked: Asked
  readonly style: CssomNode
  readonly node: FomNode | null
  readonly dom: DomNode
  readonly extent: number
}

const scoreStated = (input: Scoring): Outcome => {
  const {asked, hint, style, extent} = input
  if (hint.kind === 'gap')
    return spaced({
      amount: hint.amount,
      agreement: agreedOn({asked, property: GAP_PROPERTY}),
      lengths: lengthAt({stated: asked.stated, key: asked.target, property: GAP_PROPERTY, design: asked.design}),
      style,
      properties: GAP_PROPERTIES[hint.axis],
      extent,
    })
  if (hint.kind === 'pad') {
    const sides = padSides({hint, asked, style, extent})
    return sides.length === NOTHING ? unscored(style, PAD_PROPERTIES) : worst(sides)
  }
  if (hint.kind === 'type') return scoredType({hint, asked, style, node: input.node, dom: input.dom, extent})
  if (hint.kind === 'text') return said({agreement: agreedOn({asked, property: TEXT_PROPERTY}), renders: hint.renders})
  if (hint.kind === 'stroke') return drawnEdges({asked, style, properties: strokeProperties(input.dom.tag)})
  if (hint.kind === 'radius') return roundedCorners({asked, style, extent})
  if (hint.kind === 'effect') return cast({hint, asked, style})
  if (hint.kind === 'paint') return painted({asked, style})
  if (hint.kind === 'align') return pushed(style)
  if (hint.kind === 'fill') return filled({hint, asked})
  return ABSENT
}

const score = (input: {
  readonly hint: Hint
  readonly asked: Asked
  readonly measured: Measured
  readonly design: Tree<FomNode>
  readonly paired: ReadonlyMap<string, string>
}): Outcome | null => {
  const style = input.measured.cssom.byKey[input.asked.target]
  const dom = input.measured.dom.byKey[input.asked.target]
  if (style === undefined || dom === undefined) return null
  const {asked, hint} = input
  const node = input.design.byKey[asked.design] ?? null
  const extent = Math.max(dom.box.w, dom.box.h)
  if (hint.kind === 'flow') return scoreFlow(hint, style)
  if (hint.kind === 'control') return scoreControl(hint, dom)
  if (hint.kind === 'painted-by') return scorePaintedBy(hint, style)
  if (hint.kind === 'media') return scoreMedia(hint, style)
  if (hint.kind === 'bleed') return scoreBleed({hint, dom, tree: input.measured.dom, extent})
  if (hint.kind === 'reflow')
    return scoreReflow({
      hint,
      reading: {dom, style},
      keeps: keepsItsSmallestChild({stated: asked.stated, key: asked.target, design: asked.design}),
    })
  const axes = axesReadAgainstTheBox(hint)
  if (axes !== null)
    return apartNowhere({hint, outcome: laidOut({asked, style, dom, node, paired: input.paired, axes, extent})})
  if (hint.kind === 'growth') return grown({hint, style})
  const edgeStyle = readEdgeStyle(style, {node, tag: dom.tag})
  if (hint.kind === 'escape')
    return PAINT_PROPERTIES.includes(hint.property)
      ? painted({asked, style})
      : scoreEscape({hint, reading: {style: edgeStyle, extent}, asked})
  return scoreStated({hint, asked, style: edgeStyle, node, dom, extent})
}

export const deltaMachine: DeltaMachine = (input) => {
  const agreements = scoreAgreements(input.stated)
  const units = readUnits(input.observed)
  const settled = settledPairs(input.standings)
  const pairs = new Map<string, readonly Edge[]>()
  const paired = new Map<string, string>()
  const seating = new Map<string, Set<string>>()
  const outscored = new Map<Edge, Outscored>()
  for (const edge of input.pairs) {
    if (edge.kind !== 'fom-dom') continue
    const seat = readOutscored(edge)
    if (seat !== null) outscored.set(edge, seat)
    const at = namedBy({target: edge.right.key, design: edge.left.key})
    pairs.set(at, [...(pairs.get(at) ?? []), edge])
    paired.set(edge.left.key, edge.right.key)
    if (edge.cover === undefined) continue
    const held = namedBy({target: edge.right.key, design: edge.cover.id})
    seating.set(held, (seating.get(held) ?? new Set<string>()).add(edge.left.key))
  }
  const deltas = input.hints.flatMap((hint): readonly Delta[] => {
    if (!('target' in hint)) return NO_DELTAS
    const target = hint.target.key
    const named = pairs.get(namedBy({target, design: hint.design.key})) ?? NO_PAIRS
    if (named.length === 0) return NO_DELTAS
    const asked: Asked = {
      agreements,
      stated: input.stated,
      target,
      design: hint.design.key,
    }
    const scored = input.observed.flatMap((measured) => {
      const outcome = score({hint, asked, measured, design: input.design, paired})
      return outcome === null ? [] : [outcome]
    })
    const outcome = worst(scored)
    const expectedByChance = ONE / outcome.alternatives
    const undistinguished = expectedByChance >= reportWhenExpectedByChanceBelow
    return named.map((pair): Delta => {
      const stands = standsOn({
        pair,
        hint,
        shared: sharesItsCover({pair, seating}),
        outscored: outscored.get(pair) ?? null,
        doubt: {settled, boxes: readPairBoxes({pair, read: {design: input.design, observed: input.observed}})},
      })
      return {
        pair,
        address: readAddress({node: pair.right, units}),
        hint,
        stands,
        honoured: undistinguished || stands !== CONFIDENT ? 'advisory' : outcome.verdict,
        ...(outcome.statedPx === undefined ? {} : {statedPx: outcome.statedPx}),
        observed: outcome.observed,
        commonRegion: input.region,
        expectedByChance,
      }
    })
  })
  return {deltas}
}
