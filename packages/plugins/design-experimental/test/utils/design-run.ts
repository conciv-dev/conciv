import {join} from 'node:path'
import {SessionId} from '@conciv/protocol/schema/session-id'
import {eq} from 'drizzle-orm'
import {Effect} from 'effect'
import {applyEdit} from './bench/edits.js'
import {coverageScorer} from '../../src/check/check-scorer.js'
import {readDesignFill, writtenColor} from '../../src/check/color-scorer.js'
import {readDomParents} from '../../src/check/text-scorer.js'
import {readDesignRole} from '../../src/hints/control.js'
import {deltaMachine, type DeltaInput} from '../../src/check/delta-machine.js'
import {comparedAt, designAtIntervals, unionOfIntervals} from '../../src/check/at-intervals.js'
import {readStated, scoreAgreements} from '../../src/check/stated-tree.js'
import {corpusMeasurer, CORPUS_TAB} from './corpus/measurer.js'
import {designErrors} from '../../src/errors/errors.js'
import {
  along,
  bleedingSides,
  FIXED_AXES,
  fixesTheAxis,
  readArrangement,
  readHints,
  readImagePaint,
  readInsets,
  readPagePartners,
  spokenBleed,
  statesMedia,
} from '../../src/hints/hint-reader.js'
import {readOwnPaint, readPainter, type Painter} from '../../src/hints/painted-by.js'
import type {Arrangement} from '../../src/hints/reflow.js'
import type {Hint} from '../../src/hints/hint.js'
import type {Setup} from '../../src/hints/setup.js'
import type {Counts, Delta} from '../../src/model/check.js'
import type {Declaration} from '../../src/model/declaration.js'
import type {Dialect} from '../../src/model/dialect.js'
import {mintFingerprint} from '../../src/model/fingerprint.js'
import {CORNERS} from '../../src/model/geometry.js'
import type {Mapping, Revision, Standing} from '../../src/model/mapping.js'
import type {AnyNode, CssomNode, DomNode, FomNode, FomReflow, FomShadow, Measured} from '../../src/model/nodes.js'
import {NOTHING_UNREAD, type Tree, type Unread, type Unreached, type Unserved} from '../../src/model/tree.js'
import {settleTarget} from '../../src/pairing/settle.js'
import {GET_DEADLINE, MEASURED_TOLERANCES, NO_DIALECT, PAGE_WIDTHS} from '../../src/pairing/tolerances.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import {fitUnit, readStatedSpacings} from '../../src/resolve/unit-fit.js'
import type {Edit} from './bench/service.js'
import {readRunScore, writtenRate, writtenReach, type RunScore} from './bench/run-score.js'
import type {ChosenStrategies} from '../../src/services/chosen.js'
import {Measurer} from '../../src/services/measurer.js'
import type {Pairing} from '../../src/services/pair.js'
import {MappingStore} from '../../src/services/mapping-store.js'
import {StoreDb} from '../../src/store/mapping-store.js'
import {runs, settings} from '../../src/store/store-schema.js'
import {readDepartures} from '../../src/tools/departures.js'
import {readExpressible, type Unexpressible} from '../../src/tools/expressible.js'
import {readPlaces} from '../../src/tools/source-place.js'
import {
  RegionSchema,
  type Departure,
  type DesignRef,
  type Looked,
  type Region,
  type Verdict,
} from '../../src/tools/schemas.js'
import {readScored} from '../../src/tools/standings.js'
import {corpusSettleServices} from './corpus-settle.js'

const NONE = 0

const ONE = 1

const BOTH_EDGES = 2

const SPECIFICITY: Declaration['specificity'] = [0, 1, 0]

const FIRST_IN_ORDER = 0

export type RunBy = 'tool' | 'bench' | 'test'

export type Finding = {
  readonly design: string
  readonly page: string
  readonly node: string
  readonly kind: Hint['kind']
  readonly verdict: Delta['honoured']
  readonly observed: string | null
}

export const testRun = (input: {
  readonly route: string
  readonly design: DesignRef
  readonly channels: readonly Channel[]
  readonly widths?: readonly number[]
}): RunInput => ({...input, by: 'test', widths: input.widths ?? PAGE_WIDTHS})

export const spokenDialect = (input: {
  readonly tokens: Dialect['tokens']
  readonly utilities: Dialect['utilities']
  readonly authored?: Dialect['authored']
}): Dialect => ({
  tokens: input.tokens,
  utilities: input.utilities,
  scale: null,
  authored: input.authored ?? ((token) => `var(${token})`),
  containerQueries: false,
})

export const CHANNELS: readonly [
  'retext',
  'padding',
  'gap',
  'font size',
  'fixed size',
  'fill',
  'control',
  'flow',
  'reflow',
  'paint',
  'align',
  'media',
  'bleed',
  'stroke',
  'radius',
  'effect',
  'painted-by',
] = [
  'retext',
  'padding',
  'gap',
  'font size',
  'fixed size',
  'fill',
  'control',
  'flow',
  'reflow',
  'paint',
  'align',
  'media',
  'bleed',
  'stroke',
  'radius',
  'effect',
  'painted-by',
]

export type Channel = (typeof CHANNELS)[number]

export const AGREEING_RADIUS = '20px'

const INK: Dialect = spokenDialect({
  tokens: [
    {
      name: '--ink',
      value: '#000000',
      scheme: 'any',
      condition: '',
      roles: ['color'],
      source: 'the channel that proves the paint reader',
      from: 'parsed',
    },
  ],
  utilities: [],
})

const WRITTEN_WIDTH = 0.6

const EDGE_COLOURS: readonly string[] = ['#aeb9e1', '#343b4f', '#7e89ac', '#0b1739', '#e9eaf3', '#05c168']

const EDGES: Dialect = spokenDialect({
  tokens: EDGE_COLOURS.map((value, at) => ({
    name: `--edge-${String(at)}`,
    value,
    scheme: 'any' as const,
    condition: '',
    roles: ['color' as const],
    source: 'the channel that proves a stroke is scored',
    from: 'parsed' as const,
  })),
  utilities: [
    {
      className: 'border',
      property: 'border-width',
      value: `${String(WRITTEN_WIDTH)}px`,
      condition: '',
      roles: ['spacing'],
      px: WRITTEN_WIDTH,
      source: 'the channel that proves a stroke is scored',
    },
  ],
})

const CAST_LENGTHS: readonly number[] = [0, 8, 28]

const SHADES: Dialect = spokenDialect({
  tokens: [
    {
      name: '--shade',
      value: '#010511',
      scheme: 'any',
      condition: '',
      roles: ['color'],
      source: 'the channel that proves an effect is scored',
      from: 'parsed',
    },
  ],
  utilities: CAST_LENGTHS.map((px) => ({
    className: `shadow-${String(px)}`,
    property: 'box-shadow',
    value: `${String(px)}px`,
    condition: '',
    roles: ['spacing' as const],
    px,
    source: 'the channel that proves an effect is scored',
  })),
})

const STATED_TYPE = '25px'

const TYPES: Dialect = spokenDialect({
  tokens: [
    {
      name: '--text-base',
      value: STATED_TYPE,
      scheme: 'any',
      condition: '',
      roles: ['type'],
      source: 'the channel that proves a type step is scored',
      from: 'parsed',
    },
  ],
  utilities: [],
})

const STATED_WIDTH = '300px'

const WIDTHS: Dialect = spokenDialect({
  tokens: [
    {
      name: '--size-card',
      value: STATED_WIDTH,
      scheme: 'any',
      condition: '',
      roles: ['size'],
      source: 'the channel that proves a fixed size is scored',
      from: 'parsed',
    },
  ],
  utilities: [],
})

const ROUNDS: Dialect = spokenDialect({
  tokens: [
    {
      name: '--radius-lg',
      value: AGREEING_RADIUS,
      scheme: 'any',
      condition: '',
      roles: ['radius'],
      source: 'the channel that proves a corner radius is scored',
      from: 'parsed',
    },
  ],
  utilities: [],
})

export const CHANNEL_DIALECTS: Readonly<Record<Channel, Dialect | null>> = {
  retext: null,
  'fixed size': WIDTHS,
  padding: null,
  gap: null,
  'font size': TYPES,
  fill: null,
  control: null,
  flow: null,
  reflow: null,
  paint: INK,
  align: null,
  media: null,
  bleed: null,
  stroke: EDGES,
  radius: ROUNDS,
  effect: SHADES,
  'painted-by': null,
}

export type Target = {
  readonly channel: Channel
  readonly design: string
  readonly page: string | null
  readonly fact: string
}

const NO_SELECTORS: readonly Selector[] = []

export type Found = {
  readonly named: string
  readonly design: string
  readonly page: string | null
  readonly fact: string
}

export type RunRow = Omit<typeof settings.$inferSelect, 'id'> & typeof runs.$inferSelect

export type Touched = {
  readonly named: string
  readonly page: string | null
  readonly departs: Finding['verdict']
  readonly subtree: readonly string[]
  readonly pageNodes: number
  readonly inside: readonly Move[]
  readonly outside: readonly Move[]
}

export type Across = {
  readonly intervals: number
  readonly hints: number
  readonly unevaluable: number
  readonly kinds: Readonly<Record<string, number>>
}

export type RunRecord = {
  readonly revision: Revision
  readonly route: string
  readonly design: DesignRef
  readonly region: Region
  readonly by: RunBy
  readonly facts: RunRow
  readonly paired: boolean
  readonly complete: boolean
  readonly edges: number
  readonly matched: number
  readonly tentative: number
  readonly lost: number
  readonly orphan: number
  readonly pairedLeft: number
  readonly pairedRight: number
  readonly unpairedLeft: number
  readonly unpairedRight: number
  readonly counts: Counts
  readonly hints: Readonly<Record<string, number>>
  readonly setup: readonly Setup[]
  readonly across: Across
  readonly unexpressible: readonly Unexpressible[]
  readonly unserved: readonly Unserved[]
  readonly unreached: readonly Unreached[]
  readonly unread: readonly Unread[]
  readonly score: RunScore
  readonly verdict: Verdict
  readonly findings: readonly Finding[]
  readonly departures: readonly Departure[]
  readonly targets: readonly Target[]
  readonly found: readonly Found[]
  readonly parents: Readonly<Record<string, string>>
  readonly touched: Touched | null
  readonly gaps: readonly string[]
}

type Laid = {readonly dom: DomNode; readonly style: CssomNode | null}

type Placed = {readonly node: FomNode; readonly laid: Laid | null}

type Stated = {
  readonly node: FomNode
  readonly parent: FomNode | null
  readonly frame: FomNode | null
  readonly siblings: readonly Placed[]
  readonly laid: Laid | null
  readonly painter: Painter | null
}

export type Selector = {readonly named: string; readonly states: (stated: Stated) => string | null}

const statedText = ({node}: Stated): string | null => {
  const said = node.text?.content ?? null
  return said === null ? null : `states the text ${JSON.stringify(said)}`
}

const statedSize = ({node}: Stated): string | null =>
  node.text === null ? null : `states font-size ${String(node.text.typography.size)}px`

const statedFixedSize = ({node, parent, frame, laid}: Stated): string | null => {
  if (laid === null || parent === null) return null
  const widthwise = FIXED_AXES.find((one) => one.axis === 'width')
  if (widthwise === undefined || !fixesTheAxis({node, parent, axis: widthwise})) return null
  if (Math.abs(laid.dom.box.w - node.box.w) > MEASURED_TOLERANCES.lengthPx) return null
  if (frame !== null && bleedingSides(readInsets(frame.box, node.box)).length !== NONE) return null
  return `states a fixed width of ${String(node.box.w)}px the page lays out at that width`
}

const statedPadding = ({node}: Stated): string | null => {
  const padding = node.autoLayout?.padding ?? null
  if (padding === null) return null
  return `states padding ${[padding.top, padding.right, padding.bottom, padding.left].map(String).join('/')} px`
}

const statedGap = ({node}: Stated): string | null => {
  const layout = node.autoLayout
  if (layout === null || layout.gap === null) return null
  return `states a ${String(layout.gap)}px gap along the ${layout.axis}`
}

const statedPaint = ({node}: Stated): string | null => {
  const [paint] = node.fills
  if (paint === undefined) return null
  if (paint.layer !== 'solid') return `states a ${paint.layer} paint`
  const {color} = paint
  return `states the solid paint rgba(${[color.r, color.g, color.b, color.a].map(String).join(' ')})`
}

const statedRole = ({node}: Stated): string | null => {
  const role = readDesignRole(node)
  return role === null ? null : `states the ${role} control ${JSON.stringify(node.name)}`
}

const statedFlow = ({node}: Stated): string | null => {
  const layout = node.autoLayout
  if (layout === null) return null
  return `states a ${layout.axis} flow, ${layout.justify} along it and ${layout.align} across it`
}

const ARRANGES_AS: Readonly<Record<FomReflow['kind'], Arrangement>> = {stack: 'column', wrap: 'wrap', scroll: 'scroll'}

const statedReflow = ({node, laid}: Stated): string | null => {
  const {reflow} = node
  if (reflow === null || laid === null) return null
  const arranges = readArrangement({dom: laid.dom, style: laid.style})
  if (arranges === null || arranges === ARRANGES_AS[reflow.kind]) return null
  const under = reflow.minChildWidth === null ? '' : ` once a child would go under ${String(reflow.minChildWidth)}px`
  return `states a ${reflow.kind}${under}, and the page lays a ${arranges} out`
}

const statedTextPaint = ({node}: Stated): string | null => {
  if (node.text === null) return null
  const [paint] = node.fills
  if (paint === undefined || paint.layer !== 'solid') return null
  const {color} = paint
  return `states the text painted rgba(${[color.r, color.g, color.b, color.a].map(String).join(' ')})`
}

const statedPush = ({node, parent, siblings, laid}: Stated): string | null => {
  const layout = parent?.autoLayout ?? null
  if (layout === null || laid === null) return null
  const placed = siblings.filter((sibling) => sibling.laid !== null)
  const ordered = placed.toSorted(
    (left, right) => along(left.node.box, layout.axis).start - along(right.node.box, layout.axis).start,
  )
  const at = ordered.findIndex((sibling) => sibling.node === node)
  const previous = ordered[at - ONE]
  if (at !== ordered.length - ONE || previous === undefined) return null
  const before = along(previous.node.box, layout.axis)
  const slack = along(node.box, layout.axis).start - (before.start + before.size)
  if (slack <= (layout.gap ?? NONE) + MEASURED_TOLERANCES.lengthPx) return null
  return `states the last child along the ${layout.axis}, pushed ${String(Math.round(slack))}px past ${JSON.stringify(previous.node.name)} to the end`
}

const statedMedia = ({node}: Stated): string | null => {
  if (!statesMedia(node) || node.box.w <= NONE || node.box.h <= NONE) return null
  const paint = readImagePaint(node)
  const box = `${String(node.box.w)} by ${String(node.box.h)}`
  return `states a ${box} image box with ${paint === null ? 'no fit' : paint.fit}`
}

const statedBleed = ({node, frame}: Stated): string | null => {
  if (frame === null) return null
  const insets = readInsets(frame.box, node.box)
  const sides = bleedingSides(insets)
  return sides.length === NONE ? null : `runs ${spokenBleed(insets, sides)} of the frame it sits in`
}

const statedStroke = ({node, laid}: Stated): string | null => {
  const {stroke} = node
  if (stroke === null || laid === null) return null
  return `states a ${String(stroke.weight)}px stroke the page lays out`
}

const statedRadius = ({node, laid}: Stated): string | null => {
  const {radius} = node
  if (radius === null || laid === null) return null
  const rounded = CORNERS.map((corner) => radius[corner])
  const [first] = rounded
  if (first === null || first === undefined || first <= NONE) return null
  return rounded.every((px) => px === first)
    ? `states a ${String(first)}px radius on every corner the page lays out`
    : null
}

const castShadows = (node: FomNode): readonly FomShadow[] =>
  node.effects.flatMap((effect) => ('blur' in effect ? [effect] : []))

const statedShadow = ({node, laid}: Stated): string | null => {
  if (laid === null) return null
  const [shadow] = castShadows(node)
  if (shadow === undefined) return null
  return `states a ${shadow.layer} blurred ${String(shadow.blur)}px the page lays out`
}

const statedPaintSource = ({node, laid, painter}: Stated): string | null => {
  if (laid === null || painter === null) return null
  const fill = readDesignFill(node)
  if (fill === null || fill.surface !== 'flat') return null
  if (readOwnPaint(laid.style) !== 'transparent') return null
  return `states the flat paint ${writtenColor(fill.color)} the page node paints nothing of, carrying it from ${painter.key} ${String(painter.layer)} above`
}

export const PAINTS_ITS_BACKGROUND: Selector = {
  named: 'a node whose background paints',
  states: statedPaint,
}

const STATES: Readonly<Record<Channel, (stated: Stated) => string | null>> = {
  retext: statedText,
  padding: statedPadding,
  gap: statedGap,
  'font size': statedSize,
  'fixed size': statedFixedSize,
  fill: statedPaint,
  control: statedRole,
  flow: statedFlow,
  reflow: statedReflow,
  paint: statedTextPaint,
  align: statedPush,
  media: statedMedia,
  bleed: statedBleed,
  stroke: statedStroke,
  radius: statedRadius,
  effect: statedShadow,
  'painted-by': statedPaintSource,
}

type Descended = {readonly node: FomNode; readonly parent: FomNode | null; readonly frame: FomNode | null}

const framedIn = (node: FomNode, frame: FomNode | null): FomNode | null => {
  if (node.clips === null) return null
  return node.clips ? node : frame
}

const inDesignOrder = (node: FomNode, parent: FomNode | null, frame: FomNode | null): readonly Descended[] => [
  {node, parent, frame},
  ...node.children.flatMap((child) => inDesignOrder(child, node, framedIn(node, frame))),
]

const readTargets = (input: {
  readonly design: Tree<FomNode>
  readonly mapping: Mapping
  readonly page: Tree<DomNode> | null
  readonly cssom: Tree<CssomNode> | null
  readonly channels: readonly Channel[]
  readonly selectors: readonly Selector[]
}): {readonly targets: readonly Target[]; readonly found: readonly Found[]} => {
  const paired = new Map([...readPagePartners(input.mapping)].map(([key, partner]) => [key, partner.page.key] as const))
  const ordered = inDesignOrder(input.design.root, null, null)
  const laidOut = (key: string): Laid | null => {
    const at = paired.get(key)
    const dom = at === undefined ? undefined : input.page?.byKey[at]
    return dom === undefined ? null : {dom, style: input.cssom?.byKey[dom.key] ?? null}
  }
  const placed = (node: FomNode): Placed => ({node, laid: laidOut(node.key)})
  const ancestry = input.page === null ? new Map<string, DomNode>() : readDomParents(input.page)
  const painting = (laid: Laid | null): Painter | null =>
    laid === null ? null : readPainter({dom: laid.dom, parents: ancestry, cssom: input.cssom})
  const firstStating = (states: (stated: Stated) => string | null): Found | null => {
    const [first] = ordered.flatMap((descended) => {
      const laid = laidOut(descended.node.key)
      const fact = states({
        node: descended.node,
        parent: descended.parent,
        frame: descended.frame,
        siblings: (descended.parent?.children ?? []).map(placed),
        laid,
        painter: painting(laid),
      })
      return fact === null ? [] : [{design: descended.node.key, fact}]
    })
    if (first === undefined) return null
    return {named: '', design: first.design, page: paired.get(first.design) ?? null, fact: first.fact}
  }
  return {
    targets: input.channels.flatMap((channel): readonly Target[] => {
      const stating = firstStating(STATES[channel])
      return stating === null ? [] : [{channel, design: stating.design, page: stating.page, fact: stating.fact}]
    }),
    found: input.selectors.flatMap((selector): readonly Found[] => {
      const stating = firstStating(selector.states)
      return stating === null ? [] : [{...stating, named: selector.named}]
    }),
  }
}

const RUN_GAPS: readonly string[] = [
  'the design side is a recording, read through recordedDesignSource, so nothing here reaches Figma: a corpus design comes from its fixture, a live pair from the document its run served, and any other node from the designs the store already holds',
  'the page side is a recording: a corpus page is rebuilt from its dom rows, whose cssom carries background-color and color and no declaration at all, while a live pair is the Measurement the page itself sent, declarations and stamps included',
  'a run of a live pair carries no dialect, because a recording holds the design and the page and not the token table the project spoke, so every colour the project named reaches the escape tier here and a paint hint that named a token in the live run is reported as an escape instead',
  'a live pair records one measure reply per tool, and this run settles the design_get reply alone; the design_check reply, whose boundary search starts at another width and whose intervals therefore differ, is recorded beside it and read by nothing',
  'a live pair records the picture of its design node, and shootRecorded looks for a corpus recording under shots/, so the pixel pass observes nothing of a live pair',
  'a deviation is composed into the Measurer in test, because EditSchema states no declaration edit',
  'stages: the timings are the ones settleTarget wrote, so measureMs times reading a recording, not a browser',
  'unpairedRight: counted by the harness from the page tree, because no standing is kept for the page side',
  'fill: the paint kind wants a colour token and no channel but paint carries a dialect, so a repaint of a flat surface reports through the escape tier and never as a paint hint',
  'flow: the recorded page declares no display anywhere, so an undeviated page can only report advisory:unstated and the deviation declares display and flex-direction at the one node; a declaration-only deviation leaves the dom alone and readPageHash reads the dom alone, so the store reuses the run row the baseline wrote and files the deviated solve of 50 edges under the revision that already names the 54 the baseline settled',
  'reflow: a stated reflow reaches violated only once the container is too narrow for its children to keep the stated minimum, so this deviation crowds the page node by 320px and declares nothing; the first design node stating a reflow is w:0:41, which the page already stacks, and crowding it re-pairs that design node to the page wrapper above it, so the channel names the first stated reflow the page lays out as a row and the two readers of a reflow, the one that emits it and the one that scores it, both read the same crowding',
  'paint: the paint kind emits only once a colour token names the design colour, so this channel carries a dialect of one colour token in its baseline and in its deviation both; the verdict comes from the same painted scorer the fill channel reaches through the escape tier, and what this channel adds is that readPaint names the token rather than stating the hex',
  'align: the align reader needs a node in its place, so the align channel is the one STATES answers from a parent and the siblings beside it rather than from the node alone, and the page is deviated by pulling the last child back against the one before it rather than by a declaration, because readAlign reads the boxes and no margin the page declares',
  'escape: every escape this corpus reaches is already deviated under another name, the gap channel taking column-gap, the font size channel font-size and the fill channel background-color; a pad escape wants a design stating a non-zero padding and figma3-tagged-nodes states 0/0/0/0 on each of its four auto-layout frames, and the unit escape wants three distinct stated spacings where this design states one, 24px',
  'painted-by: the hint is read only where the page node paints nothing of its own, and scorePaintedBy reads that same node, so within one measurement its honoured branch is unreachable and every painted-by finding this harness takes is advisory; the channel therefore asks for advisory rather than violated, and what it proves is that readPainter names the nearest painted ancestor and counts the levels up to it and that deltaMachine carries that reading to the painted node, not that a page can violate it',
  'painted-by: the channel deviates the page parent of the node it names rather than the node itself, because painting the node itself stops the hint being read at all and leaves nothing to move; it is the one channel whose touched page is not the page the finding sits on, and a run observes nothing of a painted-by read across widths, where a node transparent at one width and painted at another is the only way the honoured branch could ever be reached',
  'escape: a colour departure is proved on the page root of /chal1-figma3 by its own case rather than by a channel, because what the case asks of the answer is the departure field the hint carries, which no channel assertion reads; the two scenarios differ in the token table alone and the same page value is declared in both, so the suspect side is decided by the vocabulary and by nothing else, and a run observes nothing of a length escape carrying a departure, which no resolver path yet writes',
  'setup: the kind names no node and every channel asserts at a node, so it is proved by its own case over three runs of one route, told apart by the region alone: the region the design does not hold, a region of one 399x0 line the pairing leaves unplaced, and the region the whole design root names; a run observes nothing of a setup read where the design itself was unread, because the corpus door always answers a tree',
  'locality: the fill channel deviates the page root, whose subtree is 50 of 51 page nodes, so nothing moving outside it says almost nothing; gap covers 17 of 51 and reflow 10, flow and padding 9, and retext, font size, paint and media one each',
  'media: the fit is the only media fact this corpus can compare, because its cssom carries no width, no height and no aspect-ratio and its dom rows carry no natural size, so a run observes nothing of the ratio, the size or the mark the hint states beside it; the design node it names states a crop, which the corpus reader reads as an image paint fitting cover, and the page declares no object-fit at all, so the undeviated reading is advisory:unstated and only a declared fit reaches a verdict',
  'padding: a stated zero the page already agrees with is deliberately not emitted, so an undeviated page carries no pad hint by design and not by defect, and this run reaches the pad path only once a deviation creates one, observing nothing of the zero-area filter and nothing of the whole-inset rejection in readPad',
  'gap: the design states a 24px gap that resolves to an escape, so every gap finding here is scored by the escape tier, which compares lengths; a token amount and none are now compared by length too, and only a relation still reaches grouping, a path no run of this test takes, so a run observes nothing about whether gap reports a departure once its amount is a relation',
  'font size: the channel pairs to the page key 6, a marked-up fragment of the text run the design states, so a finding there reads the size that fragment inherits and not the size the whole run renders',
  'line breaks: a container holding its own words alongside a child that holds more is read from the whole string the page reports, and that string drops the break between them, while the letter count guarding the reading counts only non-whitespace, so a reading with every letter and one space missing passes it; counting whitespace would refuse readings whose spacing the page merely collapsed differently, and where the break sat is not recoverable from what the harvest records, so this run observes nothing of a space lost that way',
  'a departure reported for an undeviated baseline is either a real departure in the recorded page or a defect in a reader, and nothing the harness measures separates the two, only a reader of this record can; the prior leans to a reader defect, because the page was recorded from a build of this design and the corpus claims no disagreement anywhere, its matched, error and spurious columns rating the pairing and never the page against the design',
  'control: a design states a control only on a frame, an instance or a component, because a group and a rectangle carry no properties to state one, and a stated role no html tag expresses is advisory, because the page can carry such a role on a node below the one the design paired to and the reader reads the paired node alone; so the only role this corpus scores is the navigation figma3 states on 0:48, and the ten Checkbox instances figma4 states (54:8751 to 54:8886, each paired to a div) are reported and never scored',
  'corpus fixture chal1-figma-div-dom.json holds two dom rows with no all field, which the row schema now requires, and no test in this suite loads that fixture, so the suite gates green over a fixture a reader of it would find invalid',
  'bleed: a departure is read from boxes alone on both sides, so a page that runs past its frame by a transform the boxes already carry reads as the same overflow, and a run observes nothing of how the page got there',
  'bleed: the frame a design edge is measured against is the nearest ancestor the design says clips its content, and the desktop door reads that fact for no node, so a bleed is read through the REST door and this recording alone and no run of this test observes a bleed read from a design the desktop answered',
  'bleed: the channel names the first design node in order that runs past its frame, Group 95, whose page box is the only one of its size on that page; a page whose design node pairs into a stack of boxes all the same size cannot host this channel, because the nudge that pulls one inside is also what breaks the tie the other way, which is what /chal1-figma4 does with its three 300x1200 sidebar boxes',
  'bleed: /chal1-figma is the only page in this corpus a falsifiable bleed channel can sit on, and the other eight were measured rather than assumed: figma2-nodes and figma3-tagged-nodes state no bleed at all, /chal1-figma4 and /tag2-figma4-3 pair the sidebar wrapper into page boxes that tie at 1.0000 and at 0.9508 with a margin of 0.0000, so the nudge breaks the tie rather than the bleed, the three -div fixtures hold no array of dom rows at all, and /tag2-figma5-2 states Ellipse 2 2.88px past the top and 3.03px past the left, which a tuck downward leaves bleeding on the left, and a stated both is read as honoured against any observed edge, so no tuck can make that page report a departure',
  'bleed: Group 95 carries three fom-dom edges, one voted onto the page box of its own size at a confidence of 0.9983 and a margin of 0.4964, and two carried from that vote onto the section above it and onto a sibling, so this channel is the one that reads whether a hint is read against the page node the pairing decided or against whichever carried edge the edge array happens to end with; eight of the twelve design nodes this page explains over several page nodes answered the latter before, and nothing but a box-reading hint shows the difference, so a run observes nothing about a carried edge the reader of a non-geometric hint happens to keep',
  'bleed: the page lays three boxes of 0,4582 1440x268 out as siblings of one grid, and the implied group stating a column flow is voted onto the second of them by a margin the stabiliser recomputes from the modal centre offset of the whole page, so a tuck of 4, 8, 12 or 40px moves that vote to the first of the three and the flow finding with it, while 14 through 36 leaves it where it stands; the tuck is 24px for that reason and not because 24 says anything, and a run observes nothing of what this channel reports on a page whose deviation does break such a tie',
  'bleed: tucking the hero art down 24px leaves the smallest separated column gap between the hero section children unread on both sides, because its children overlap along the row, so nothing moving outside the subtree rests on no gap and no pad hint reaching a verdict at any of them; the six of the seven the gold names state no auto-layout and are paired at 0.9984 or better, while the nearest auto-layout design node reaches 0.0879 against any of the seven, so a run observes nothing of what this channel reports on a page whose bleeding node sits among auto-layout siblings',
  'gap: a smallest gap is now read among the children a row actually separates, so an implied group holding each row item beside the contents of that item reads the 30px it states rather than the 350px its flattened children overlap by; three such groups on /chal1-figma reported a departure against a page that declares no gap at all, naming nothing they observed, and the reading that replaced it is the gap the design states on the design side and the smallest separated gap on the page side, so a run observes nothing of a node that states no gap and whose children do separate, the only reading still measured on both sides',
  'fixed size: figma4-tagged-nodes records layoutSizing on 406 nodes, and 315 of them are groups, vectors, rectangles, text runs and ellipses whose stated box is the bounds of what is inside it and not a number an author set; before the kind gate those reported 36 violated findings on a page that is its own baseline, every one of them fractional (13.33, 10.77, 10.5, 6.09) because it was art bounds, which is what decided that a size is stated only on a frame, an instance or a component',
  'fixed size: of the 91 frames and instances left, the page lays all but one out at the width the design fixes, so this channel is the one whose baseline agrees before it is deviated rather than one whose page is grounded by a declaration; the one that does not is Sidebar Wrapper, 300x1200 inside a 1143px frame, whose height the design itself does not hold and whose width the page lays out at 300',
  'fixed size: the channel names the first node in design order whose fixed width the page already lays out, which is neither the region root, whose subtree is the whole page, nor a node that also runs past its frame, because narrowing such a node moves the bleed finding at the same node; a page box narrowed by 8px is four times the length tolerance and a thirty-seventh of this 300px box',
  'fixed size: a fixed height is read by the same reader and moved by no deviation this harness states, which the unit case over a page box of another height reaches instead; and the corpus carries no dialect, so every fixed size it states reaches the escape tier, and only the unit case over a spoken dialect observes a size that names a token the project has',
  'fixed size: the live pair at /pricing fixes a width on its root frame, at 390 against a page laid out at 375, and on twelve 16px check icons the pairing explains over a 277px list row each, so that pair hosts the sweep proving a size is read nowhere a box hugs, fills, or is a group or a vector, and not the deviation, which this corpus hosts',
  'a padding deviation perturbs the solve as well, 41 edges down to 40 with one node stranded, so each scenario holding its own baseline is what keeps the stores apart, not a deviation leaving the pairing alone',
  'stroke and effect: the first node figma4-tagged-nodes states a stroke on is a zero-width divider the pairing leaves unplaced, so both channels name the first stated node the page lays out, and a reader asked for an unplaced stroke is observed by nothing here',
  'stroke and effect: a border width and a box-shadow are both read into the appearance fingerprint readAppearance mints, so a deviation that declares one changes the print the baseline stored for that page node, contentMoved reports the stored print gone and the target re-pairs rather than reading the row it settled; that is why these two channels mint a revision beyond their baseline where flow and media reuse one, those two declaring display, flex-direction and object-fit, which no scored property names, and a run observes nothing of a scored declaration landing on a page node that carried no scored property at all, because every one of the 447 page rows this route records carries a background-color and a color',
  'stroke and effect: a reader that was never read for a property says so as an escape and not as an advisory of its own kind, so a page declaring nothing carries no stroke and no effect finding to move; these two channels are therefore the ones whose scenario lays a ground the page already declares, agreeing with the design, and only then departs from it, so the finding the deviation moves is a stroke and an effect and not the unread escape beside them',
  'stroke: the ground declares the four border widths and no border colour, so readPageStroke reads a width per side and a colour on none, colourDeparts reads no painted edge at all, and whichever of the 36 stroked nodes figma4 states the pairing hands this channel agrees in the baseline at any of the 0.4, 0.6 and 0.8px weights it states; the stroke colour the hint names is resolved and never scored, because no run of this test declares a border colour on the page',
  'radius: the corpus page declares no corner radius at all, so an undeviated page carries no radius finding to move and this channel grounds the page with the radius figma3 states, agreeing with the design, before departing from it; the ground is a written declaration and not a reading of whichever node the pairing hands the channel, and of the twelve nodes figma3 states a radius on, four are groups stating 0 on every corner, seven state 20px and 0:34 states 16px, so a run whose pairing hands the channel 0:34 would report its own baseline departing rather than passing quietly',
  'radius: a corner radius names a token only where the project has one, which is why this channel carries a dialect naming a 20px radius; every other run of this suite reaches the escape tier for a radius, which compares the pixel the design rounds by against the pixel the page declares',
  'radius: every node this corpus states a radius on rounds its four corners alike, so a run observes nothing of a node whose corners are stated one by one, and nothing of a corner no door states',
  'stroke: a per-side weight is scored like any other, each of the four border widths carrying its own agreement and the worst of them speaking for the node, but figma4 states individualStrokeWeights on no node this channel reaches, so a run observes nothing of a stroke that draws one side wider than the rest',
  'effect: the shadow is compared on the part of x, y, blur and spread that departs furthest, which is one reading per node, so a page agreeing on every offset and casting the shadow in another colour is read as honoured; the shadow colour is resolved into the hint and reaches no verdict, and a box-shadow the page answers with a value no offset can be read from stays the unread escape it was',
  'effect: the channel grounds the page with the shadow I54:8623;4012:50262 states, 0 8 28 0 of #010511, because the ground is a written declaration and not a reading of whichever node the pairing hands the channel; it is the first shadow figma4 states on a node with area and it carries the gold link to a page node on this route, and a run whose pairing hands the channel another node would report its own baseline departing rather than passing quietly',
]

export type Styling = {readonly property: string; readonly value: string}

export type Restyle = {
  readonly key: string
  readonly styles: readonly Styling[]
  readonly moves: 'inset' | 'spread' | 'crowd' | 'pull' | 'tuck' | 'none'
  readonly by: number
}

export type Deviation = {readonly edit: Edit} | {readonly restyle: Restyle}

const NARROWED_BY = 8

export const narrowed = (page: string): Deviation => ({
  restyle: {key: page, styles: [], moves: 'crowd', by: NARROWED_BY},
})

const isDomNode = (node: AnyNode): node is DomNode => 'tag' in node

const readDomTree = (tree: Tree<AnyNode>): Tree<DomNode> | null => {
  const byKey: Record<string, DomNode> = {}
  for (const [key, node] of Object.entries(tree.byKey)) {
    if (!isDomNode(node)) return null
    byKey[key] = node
  }
  const root = byKey[tree.root.key]
  return root === undefined ? null : {root, byKey}
}

const pageParents = (tree: Tree<DomNode> | null): Readonly<Record<string, string>> => {
  if (tree === null) return {}
  const parents: Record<string, string> = {}
  const walk = (node: DomNode): void => {
    for (const child of node.children) {
      parents[child.key] = node.key
      walk(child)
    }
  }
  walk(tree.root)
  return parents
}

const edited = (measured: Measured, route: string, edit: Edit): Measured => {
  const page = applyEdit(
    {page: route, kind: 'fom-dom', left: measured.dom, right: measured.dom, styles: measured.cssom, gold: []},
    edit,
  )
  const grown = page === null ? null : readDomTree(page.right)
  return grown === null ? measured : {...measured, dom: grown}
}

const reprinted = (node: DomNode): DomNode => ({
  ...node,
  fingerprint: mintFingerprint({
    tag: node.tag,
    box: node.box,
    text: node.text,
    rendered: node.rendered,
    marks: node.marks,
    role: node.role,
    label: node.label,
  }),
})

const shifted = (node: DomNode, dx: number, dy: number, dw: number, dh: number): DomNode =>
  reprinted({
    ...node,
    box: {x: node.box.x + dx, y: node.box.y + dy, w: node.box.w + dw, h: node.box.h + dh},
    children: node.children.map((child) => shifted(child, dx, dy, NONE, NONE)),
  })

const movedChildren = (node: DomNode, restyle: Restyle): readonly DomNode[] => {
  if (restyle.moves === 'inset')
    return node.children.map((child) =>
      shifted(child, restyle.by, restyle.by, -BOTH_EDGES * restyle.by, -BOTH_EDGES * restyle.by),
    )
  if (restyle.moves === 'spread')
    return node.children.map((child, at) => shifted(child, at * restyle.by, NONE, NONE, NONE))
  return node.children
}

const reaching = (node: DomNode, back: number, axis: 'x' | 'y'): DomNode =>
  reprinted({
    ...node,
    box:
      axis === 'x'
        ? {...node.box, x: node.box.x - back, w: node.box.w + back}
        : {...node.box, y: node.box.y - back, h: node.box.h + back},
  })

const pulledBack = (children: readonly DomNode[], restyle: Restyle): readonly DomNode[] => {
  const at = children.findIndex((child) => child.key === restyle.key)
  const child = children[at]
  const previous = children[at - ONE]
  if (child === undefined || previous === undefined) return children
  const acrossX = child.box.x - (previous.box.x + previous.box.w)
  const acrossY = child.box.y - (previous.box.y + previous.box.h)
  const across = acrossX >= acrossY ? acrossX : acrossY
  return children.with(at, reaching(child, across - restyle.by, acrossX >= acrossY ? 'x' : 'y'))
}

const crowded = (node: DomNode, by: number): DomNode => reprinted({...node, box: {...node.box, w: node.box.w - by}})

const tucked = (node: DomNode, restyle: Restyle): DomNode =>
  restyle.moves === 'tuck' && node.key === restyle.key
    ? reprinted({...node, box: {...node.box, y: node.box.y + restyle.by}})
    : node

const restyledDom = (tree: Tree<DomNode>, restyle: Restyle): Tree<DomNode> => {
  const byKey: Record<string, DomNode> = {}
  const grow = (node: DomNode): DomNode => {
    const moved = node.key === restyle.key ? movedChildren(node, restyle) : node.children
    const children = (restyle.moves === 'pull' ? pulledBack(moved, restyle) : moved).map(grow)
    const held: DomNode = {...node, children}
    const crowdedOrNot = node.key === restyle.key && restyle.moves === 'crowd' ? crowded(held, restyle.by) : held
    const grown = tucked(crowdedOrNot, restyle)
    byKey[node.key] = grown
    return grown
  }
  return {root: grow(tree.root), byKey}
}

const LONGHANDS_OF_SHORTHAND: Readonly<Record<string, readonly string[]>> = {
  padding: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'],
  'border-width': ['border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width'],
  'border-color': ['border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'],
  'border-radius': [
    'border-top-left-radius',
    'border-top-right-radius',
    'border-bottom-right-radius',
    'border-bottom-left-radius',
  ],
}

const computedProperties = (styling: Styling): Readonly<Record<string, string>> =>
  Object.fromEntries(
    [styling.property, ...(LONGHANDS_OF_SHORTHAND[styling.property] ?? [])].map((property) => [
      property,
      styling.value,
    ]),
  )

const restyledCssom = (tree: Tree<CssomNode>, restyle: Restyle): Tree<CssomNode> => {
  const held = tree.byKey[restyle.key]
  if (held === undefined) return tree
  const grown: CssomNode = {
    ...held,
    declarations: [
      ...held.declarations,
      ...restyle.styles.map((styling) => ({
        property: styling.property,
        value: styling.value,
        authored: styling.value,
        specificity: SPECIFICITY,
        order: FIRST_IN_ORDER,
      })),
    ],
    properties: restyle.styles.reduce<Readonly<Record<string, string>>>(
      (properties, styling) => ({...properties, ...computedProperties(styling)}),
      held.properties,
    ),
  }
  const byKey = {...tree.byKey, [restyle.key]: grown}
  const root = byKey[tree.root.key]
  return root === undefined ? tree : {root, byKey}
}

const restyled = (measured: Measured, restyle: Restyle): Measured => ({
  ...measured,
  dom: restyledDom(measured.dom, restyle),
  cssom: restyledCssom(measured.cssom, restyle),
})

const deviated = (measured: Measured, route: string, deviation: Deviation | null): Measured => {
  if (deviation === null) return measured
  return 'edit' in deviation ? edited(measured, route, deviation.edit) : restyled(measured, deviation.restyle)
}

const deviatedMeasurer = (deviation: Deviation | null): Measurer => ({
  read: (input) =>
    Effect.map(corpusMeasurer.read(input), (reading) => ({
      ...reading,
      value: reading.value.map((one) => deviated(one, input.page.route, deviation)),
    })),
})

const standing = (mapping: Mapping, state: Standing['state']): number =>
  mapping.standings.filter((entry) => entry.standing.state === state).length

const NO_SHOT = 'the corpus harness compares no pictures, so this run says nothing at all about what the pixels show'

const TOOK_NO_SHOT: Looked = {
  page: null,
  design: null,
  compared: null,
  differences: [],
  unattributed: [],
  pairs: [],
  sides: [],
  unread: [{level: 'shot', at: null, reason: NO_SHOT}],
}

const countHints = (hints: readonly Hint[]): Readonly<Record<string, number>> =>
  hints.reduce<Record<string, number>>((held, hint) => ({...held, [hint.kind]: (held[hint.kind] ?? NONE) + ONE}), {})

export type RunInput = {
  readonly route: string
  readonly design: DesignRef
  readonly by: RunBy
  readonly channels: readonly Channel[]
  readonly selectors?: readonly Selector[]
  readonly region?: Region
  readonly widths?: readonly number[]
}

type Spoken = {readonly run: RunInput; readonly dialect: Dialect | null}

const deltaInput = (input: {
  readonly design: Tree<FomNode>
  readonly page: Measured
  readonly mapping: Mapping
  readonly hints: readonly Hint[]
  readonly observed: readonly Measured[]
  readonly region: Region
}): DeltaInput => {
  const stated = readStated({design: input.design, page: input.page, mapping: input.mapping})
  return {
    hash: `${input.page.dom.root.key}:${input.region.key}:${input.mapping.revision}`,
    agreements: scoreAgreements(stated),
    design: input.design,
    stated,
    hints: input.hints,
    observed: input.observed,
    pairs: input.mapping.edges,
    region: input.region,
    standings: input.mapping.standings,
  }
}

const readAcrossIntervals = (input: {
  readonly design: Tree<FomNode>
  readonly readings: readonly Measured[]
  readonly mapping: Mapping
  readonly dialect: Dialect
  readonly region: Region
}): Across => {
  const unit = fitUnit(readStatedSpacings(input.design))
  const grouped = designAtIntervals({design: input.design, readings: input.readings}).map((at) => ({
    unevaluable: at.unevaluable,
    hints:
      at.design === null
        ? []
        : comparedAt({
            hints: readHints({
              design: at.design,
              page: at.measured.dom,
              cssom: at.measured.cssom,
              mapping: input.mapping,
              dialect: input.dialect,
              resolver: ladderResolver,
              unit,
              region: input.region,
            }),
            unevaluable: at.unevaluable,
          }),
  }))
  const united = readExpressible(unionOfIntervals(grouped)).hints
  return {
    intervals: grouped.length,
    hints: united.length,
    unevaluable: grouped.reduce((held, one) => held + one.unevaluable.length, NONE),
    kinds: countHints(united),
  }
}

const runDesign = (spoken: Spoken) =>
  Effect.gen(function* () {
    const db = yield* StoreDb
    const input = spoken.run
    const settled = yield* settleTarget({
      session: SessionId.make('ses_corpus'),
      designs: [input.design],
      document: null,
      page: {route: input.route, tab: CORPUS_TAB},
      region: input.region ?? null,
      widths: input.widths ?? PAGE_WIDTHS,
      boundaries: [],
      deadline: GET_DEADLINE,
    })
    const design = settled.design
    if (design === null)
      return yield* Effect.fail(
        designErrors.SOURCE_UNREACHABLE({ref: `${input.design.file} ${input.design.node} at ${input.route}`}),
      )
    const region = input.region ?? RegionSchema.parse({model: 'fom', key: design.root.key})
    const mapping = settled.value
    const page = settled.page
    const cssom = settled.cssom
    const measured: readonly Measured[] =
      page === null || cssom === null
        ? []
        : [
            {
              width: Math.round(page.root.box.w),
              interval: settled.readings[0]?.interval ?? {
                from: Math.round(page.root.box.w),
                to: Math.round(page.root.box.w),
                fromEdge: 'range',
                toEdge: 'range',
              },
              taken: 'live',
              dom: page,
              cssom,
              stamps: settled.stamps,
            },
          ]
    const [first] = measured
    const hints =
      page === null
        ? []
        : readHints({
            design,
            page,
            cssom,
            mapping,
            dialect: spoken.dialect ?? NO_DIALECT,
            resolver: ladderResolver,
            unit: fitUnit(readStatedSpacings(design)),
            region,
          })
    const across = readAcrossIntervals({
      design,
      readings: settled.readings,
      mapping,
      dialect: spoken.dialect ?? NO_DIALECT,
      region,
    })
    const deltas =
      first === undefined
        ? []
        : deltaMachine(deltaInput({design, page: first, mapping, hints, observed: measured, region}), null).deltas
    const expressible = readExpressible(hints)
    const scored = readScored({mapping, complete: settled.complete, deltas})
    const store = yield* MappingStore
    const places = yield* readPlaces({
      hints: readExpressible(deltas.flatMap((delta) => (delta.honoured === 'violated' ? [delta.hint] : []))).hints,
      stamps: settled.stamps,
      route: input.route,
      correspondence: mapping.edges,
      openings: store.openings,
    })
    const departures = readDepartures({
      route: input.route,
      revision: mapping.revision,
      region: region.key,
      intervals: measured.map((reading) => ({
        interval: reading.interval,
        width: reading.width,
        hints,
        deltas,
      })),
      pairs: mapping.edges,
      named: mapping.edges,
      places,
      pixels: TOOK_NO_SHOT,
      dom: first?.dom ?? null,
    })
    const held = (yield* db
      .select()
      .from(runs)
      .innerJoin(settings, eq(settings.id, runs.settings))
      .where(eq(runs.id, Number(mapping.revision))))[0]
    const row: RunRow | undefined = held === undefined ? undefined : {...held.settings, ...held.runs}
    if (row === undefined) return yield* Effect.fail(designErrors.STORE({detail: 'no run row names this revision'}))
    const taken = new Set(mapping.edges.map((edge) => edge.right.key))
    const seated = new Set(mapping.edges.map((edge) => edge.left.key))
    const stood = {
      matched: standing(mapping, 'matched'),
      tentative: standing(mapping, 'tentative'),
      lost: standing(mapping, 'lost'),
      orphan: standing(mapping, 'orphan'),
    }
    const verdicted = {
      honoured: deltas.filter((delta) => delta.honoured === 'honoured').length,
      violated: scored.counts.current.much,
      advisory: scored.counts.current.noticeably,
      absent: expressible.hints.length - deltas.length,
    }
    return {
      revision: mapping.revision,
      route: input.route,
      design: input.design,
      region,
      by: input.by,
      facts: row,
      paired: settled.paired,
      complete: settled.complete,
      edges: mapping.edges.length,
      matched: stood.matched,
      tentative: stood.tentative,
      lost: stood.lost,
      orphan: stood.orphan,
      pairedLeft: Object.keys(design.byKey).filter((key) => seated.has(key)).length,
      pairedRight: page === null ? NONE : Object.keys(page.byKey).filter((key) => taken.has(key)).length,
      unpairedLeft: Object.keys(design.byKey).filter((key) => !seated.has(key)).length,
      unpairedRight: page === null ? NONE : Object.keys(page.byKey).filter((key) => !taken.has(key)).length,
      counts: scored.counts.current,
      hints: countHints(expressible.hints),
      setup: expressible.hints.flatMap((hint) => (hint.kind === 'setup' ? [hint] : [])),
      across,
      unexpressible: expressible.unexpressible,
      unserved: settled.unserved,
      unreached: settled.unreached,
      unread: design.unread ?? NOTHING_UNREAD,
      score: readRunScore({
        stood,
        verdicted,
        reach: {
          unserved: settled.unserved.length,
          unreached: settled.unreached.length,
          unread: (design.unread ?? NOTHING_UNREAD).flatMap((one) => one.facts).length,
          unexpressible: expressible.unexpressible.length,
        },
      }),
      verdict: coverageScorer.verdict(scored),
      findings: deltas
        .map((delta): Finding => ({
          design: delta.pair.left.key,
          page: delta.address.names === 'unit' ? delta.address.unit.key : delta.address.node.key,
          node: delta.pair.right.key,
          kind: delta.hint.kind,
          verdict: delta.honoured,
          observed: delta.observed,
        }))
        .toSorted((one, other) =>
          `${one.design}|${one.page}|${one.kind}`.localeCompare(`${other.design}|${other.page}|${other.kind}`),
        ),
      departures,
      ...readTargets({
        design,
        mapping,
        page,
        cssom,
        channels: input.channels,
        selectors: input.selectors ?? NO_SELECTORS,
      }),
      parents: pageParents(page),
      touched: null,
      gaps: RUN_GAPS,
    } satisfies RunRecord
  })

export type Scenario = {
  readonly named: string
  readonly ground: readonly Styling[]
  readonly deviation: Deviation
  readonly departs: Finding['verdict']
  readonly dialect: Dialect | null
}

const laidUnder = (scenario: Scenario): Deviation | null => {
  const key = deviatedPage(scenario.deviation)
  if (scenario.ground.length === NONE || key === null) return null
  return {restyle: {key, styles: scenario.ground, moves: 'none', by: NONE}}
}

const laidOver = (scenario: Scenario): Deviation => {
  const {deviation, ground} = scenario
  if (ground.length === NONE || !('restyle' in deviation)) return deviation
  return {restyle: {...deviation.restyle, styles: [...ground, ...deviation.restyle.styles]}}
}

export type Differential = {
  readonly named: string
  readonly baseline: RunRecord
  readonly deviated: RunRecord
}

export type Knobs = {readonly pairing: Pairing; readonly chosen: ChosenStrategies}

const runIn = (input: {
  readonly project: string
  readonly directory: string
  readonly run: RunInput
  readonly deviation: Deviation | null
  readonly dialect: Dialect | null
  readonly knobs?: Knobs
}) => {
  const services = corpusSettleServices({
    project: input.project,
    directory: input.directory,
    pairing: input.knobs?.pairing,
    chosen: input.knobs?.chosen,
  })
  return runDesign({run: input.run, dialect: input.dialect}).pipe(
    Effect.provideService(Measurer, deviatedMeasurer(input.deviation)),
    Effect.provide(services),
    Effect.scoped,
  )
}

export const baselineDesign = (input: {
  readonly project: string
  readonly directory: string
  readonly run: RunInput
  readonly knobs?: Knobs
}): Promise<RunRecord> => Effect.runPromise(runIn({...input, deviation: null, dialect: null}).pipe(Effect.orDie))

export const sweepDesign = (input: {
  readonly project: string
  readonly directory: string
  readonly run: RunInput
  readonly scenarios: readonly Scenario[]
  readonly keep?: (label: string, record: RunRecord) => void
}): Promise<readonly Differential[]> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const differentials: Differential[] = []
      for (const [at, scenario] of input.scenarios.entries()) {
        const directory = join(input.directory, `scenario-${String(at)}`)
        const baseline = yield* runIn({
          project: input.project,
          directory,
          run: input.run,
          deviation: laidUnder(scenario),
          dialect: scenario.dialect,
        })
        input.keep?.(`${scenario.named} baseline`, baseline)
        const settled = yield* runIn({
          project: input.project,
          directory,
          run: input.run,
          deviation: laidOver(scenario),
          dialect: scenario.dialect,
        })
        const against: RunRecord = {
          ...settled,
          touched: touchedBy({
            baseline,
            against: settled,
            named: scenario.named,
            page: deviatedPage(scenario.deviation),
            departs: scenario.departs,
          }),
        }
        input.keep?.(`${scenario.named} deviated`, against)
        differentials.push({named: scenario.named, baseline, deviated: against})
      }
      return differentials
    }).pipe(Effect.orDie),
  )

export type Move = {
  readonly design: string
  readonly page: string
  readonly node: string
  readonly kind: Hint['kind']
  readonly before: string | null
  readonly after: string | null
  readonly verdict: Finding['verdict'] | null
}

const stated = (finding: Finding): string => `${finding.verdict}:${finding.observed ?? 'unstated'}`

const placedIn = (place: Departure['place']): string => {
  if (place.placed === 'untargeted') return 'place untargeted'
  if (place.placed === 'unsought') return 'place unsought'
  if (place.placed === 'unresolved') return `place unresolved at ${place.target.key}`
  if (place.placed === 'unread') return `place unread at ${place.target.key}`
  return `place ${place.source.file}:${String(place.source.line)}:${String(place.source.column)} ${place.source.component}`
}

const sawInPixels = (pixels: Departure['pixels']): string => {
  if (pixels.saw === 'nothing') return 'pixels nothing'
  if (pixels.saw === 'differences') return `pixels differences:${String(pixels.differences.length)}`
  return 'pixels unread'
}

const readAs = (pair: Departure['pairing']['page']): string => {
  if (pair === null) return 'no pair'
  const how = pair.read === 'carried' ? `carried through ${pair.through.key}` : `scored by ${pair.by}`
  return `${how} at ${pair.confidence.toFixed(3)}/${pair.margin.toFixed(3)}`
}

const pairedBy = (pairing: Departure['pairing']): string =>
  `pair page ${readAs(pairing.page)}, source ${readAs(pairing.source)}`

const readAt = (departure: Departure): string => {
  const [one] = departure.widths
  return departure.widths.length === ONE
    ? `at ${String(one)}px`
    : `over ${String(departure.interval.from)}-${String(departure.interval.to)}px, read at ${String(departure.widths.length)} widths`
}

const departureLine = (departure: Departure): string => {
  const {says} = departure
  const where = `${placedIn(departure.place)}, ${sawInPixels(departure.pixels)}, ${pairedBy(departure.pairing)}`
  if (says.answered === 'absent')
    return `  departs ${departure.design.key} ${departure.hint.kind} ${readAt(departure)}: absent, ${says.because}, ${where}`
  const {address} = says
  const at = address.names === 'unit' ? address.unit.key : address.node.key
  const held = address.names === 'unit' ? `, a unit of ${String(address.members.length)} page nodes` : ''
  return `  departs ${departure.design.key}/${at} ${departure.hint.kind} ${readAt(departure)}: ${says.verdict}:${says.observed ?? 'unstated'}, ${where}${held}`
}

const absentLines = (departures: readonly Departure[]): readonly string[] => {
  const counted = new Map<string, number>()
  for (const departure of departures)
    if (departure.says.answered === 'absent')
      counted.set(departure.says.because, (counted.get(departure.says.because) ?? NONE) + ONE)
  if (counted.size === NONE) return []
  return [
    `  absent: ${[...counted].map(([because, count]) => `${because}=${String(count)}`).join(' ')}, hints the check read and reached no verdict on`,
  ]
}

const unreadPixelLines = (departures: readonly Departure[]): readonly string[] => {
  const reasons = new Set(
    departures.flatMap((departure) =>
      departure.pixels.saw === 'unread' ? departure.pixels.unread.map((one) => one.reason) : [],
    ),
  )
  return [...reasons].map((reason) => `  pixels unread, for every departure above that says so: ${reason}`)
}

const ballotLines = (departures: readonly Departure[]): readonly string[] => {
  const [first] = departures
  if (first === undefined) return []
  return [
    `  ballots behind each departure above: design_query from=${first.ballots.from} route=${first.ballots.route} revision=${first.ballots.revision} where=leftKey == "<the design key named above>"`,
  ]
}

const departureLines = (record: RunRecord): readonly string[] => [
  ...record.departures.filter((departure) => departure.says.answered === 'scored').map(departureLine),
  ...absentLines(record.departures),
  ...unreadPixelLines(record.departures),
  ...ballotLines(record.departures),
]

const byNode = (findings: readonly Finding[]): ReadonlyMap<string, Finding> =>
  new Map(findings.map((finding) => [`${finding.design}|${finding.page}|${finding.kind}`, finding]))

export const movedBetween = (baseline: RunRecord, against: RunRecord): readonly Move[] => {
  const before = byNode(baseline.findings)
  const after = byNode(against.findings)
  return [...new Set([...before.keys(), ...after.keys()])].toSorted().flatMap((at): readonly Move[] => {
    const one = before.get(at)
    const other = after.get(at)
    const said = one === undefined ? null : stated(one)
    const says = other === undefined ? null : stated(other)
    if (said === says) return []
    const named = one ?? other
    if (named === undefined) return []
    return [
      {
        design: named.design,
        page: named.page,
        node: named.node,
        kind: named.kind,
        before: said,
        after: says,
        verdict: other?.verdict ?? null,
      },
    ]
  })
}

const descends = (parents: Readonly<Record<string, string>>, key: string, root: string): boolean => {
  let at: string | undefined = parents[key]
  while (at !== undefined) {
    if (at === root) return true
    at = parents[at]
  }
  return false
}

const readSubtree = (record: RunRecord, page: string | null): readonly string[] => {
  if (page === null) return []
  return [page, ...Object.keys(record.parents).filter((key) => descends(record.parents, key, page))].toSorted()
}

const countPageNodes = (parents: Readonly<Record<string, string>>): number =>
  new Set([...Object.keys(parents), ...Object.values(parents)]).size

export const deviatedPage = (deviation: Deviation): string | null => {
  const key = 'restyle' in deviation ? deviation.restyle.key : deviation.edit.target.key
  return key === '' ? null : key
}

const touchedBy = (input: {
  readonly baseline: RunRecord
  readonly against: RunRecord
  readonly named: string
  readonly page: string | null
  readonly departs: Finding['verdict']
}): Touched => {
  const subtree = readSubtree(input.baseline, input.page)
  const within = new Set(subtree)
  const moves = movedBetween(input.baseline, input.against)
  return {
    named: input.named,
    page: input.page,
    departs: input.departs,
    subtree,
    pageNodes: countPageNodes(input.baseline.parents),
    inside: moves.filter((move) => within.has(move.page) || within.has(move.node)),
    outside: moves.filter((move) => !within.has(move.page) && !within.has(move.node)),
  }
}

const movedLine = (where: string, move: Move): string =>
  `  ${where} ${move.design}/${move.page} at ${move.node} ${move.kind}: ${move.before ?? 'none'} -> ${move.after ?? 'none'}`

const movedLines = (where: string, moves: readonly Move[]): readonly string[] =>
  moves.length === NONE ? [`  ${where} nothing moved`] : moves.map((move) => movedLine(where, move))

const touchedLines = (touched: Touched | null): readonly string[] => {
  if (touched === null) return []
  if (touched.page === null) return [`touched nothing, the ${touched.named} scenario deviated nothing`]
  return [
    `touched ${touched.page} asking for ${touched.departs}, subtree ${String(touched.subtree.length)} of ${String(touched.pageNodes)} page nodes: ${touched.subtree.join(' ')}`,
    ...movedLines('inside', touched.inside),
    ...movedLines('outside', touched.outside),
  ]
}

export const formatRun = (record: RunRecord): string =>
  [
    `run ${record.design.file} ${record.design.node} at ${record.route}, ${record.verdict}`,
    `revision ${record.revision} by ${record.by}, paired ${String(record.paired)}`,
    `slots nearness=${record.facts.nearness} assignment=${record.facts.assignment} text=${record.facts.textStrategy} structure=${record.facts.structure}`,
    `alignmentPx=${record.facts.alignmentPx} lengthPx=${record.facts.lengthPx} flatAreaDeltaE2000=${record.facts.flatAreaDeltaE2000}`,
    `design ${record.facts.designHash.slice(0, 12)} page ${record.facts.pageHash.slice(0, 12)}`,
    `solve edges=${record.edges} paired=${record.pairedLeft}/${record.pairedRight} matched=${record.matched} tentative=${record.tentative} lost=${record.lost} orphan=${record.orphan} unpaired=${record.unpairedLeft}/${record.unpairedRight} complete=${String(record.complete)}`,
    `scored much=${record.counts.much} noticeably=${record.counts.noticeably} pins=${record.counts.pins} other=${record.counts.other}`,
    `score key=${writtenRate(record.score.key)} decided=${writtenRate(record.score.decided)} agreed=${writtenRate(record.score.agreed)}`,
    `reach ${writtenReach(record.score.reach)}`,
    ...record.unserved.map(
      (width) =>
        `  unserved ${String(width.width)}px, served ${width.instead === null ? 'nothing instead' : `${String(width.instead)}px instead`}: ${width.reason}`,
    ),
    ...record.unreached.map((door) => `  unreached ${door.door}: ${door.reason}`),
    ...record.unread.map((said) => `  unread ${said.how} ${said.facts.join(', ')}: ${said.reason}`),
    `across intervals=${record.across.intervals} hints=${record.across.hints} unevaluable=${record.across.unevaluable} ${Object.entries(
      record.across.kinds,
    )
      .map(([kind, count]) => `${kind}=${count}`)
      .join(' ')}`,
    `hints ${Object.entries(record.hints)
      .map(([kind, count]) => `${kind}=${count}`)
      .join(' ')}`,
    ...record.setup.map((said) => `  setup ${said.need} before ${said.run}: ${said.why}`),
    ...record.unexpressible.map(
      (said) => `  unexpressible ${said.kind} at ${said.design?.key ?? 'no design'}: ${said.reason}`,
    ),
    ...departureLines(record),
    ...touchedLines(record.touched),
    ...record.targets.map(
      (target) =>
        `  target ${target.channel} design ${target.design} page ${target.page ?? 'unpaired'}, ${target.fact}`,
    ),
    ...record.gaps.map((gap) => `  gap ${gap}`),
  ].join('\n')

const RECORD_MARK = 'DESIGN-RUN'

export const printRecord = (label: string, record: RunRecord): void => {
  console.log(
    formatRun(record)
      .split('\n')
      .map((line) => `${RECORD_MARK} ${label} | ${line.trimStart()}`)
      .join('\n'),
  )
}
