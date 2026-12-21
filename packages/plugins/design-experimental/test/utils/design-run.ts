import {join} from 'node:path'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {SessionId} from '@conciv/protocol/schema/session-id'
import {eq} from 'drizzle-orm'
import {Effect, Layer} from 'effect'
import {applyEdit} from '../../src/bench/edits.js'
import {coverageScorer} from '../../src/check/check-scorer.js'
import {deltaMachine, type DeltaInput} from '../../src/check/delta-machine.js'
import {readStated, scoreAgreements} from '../../src/check/stated-tree.js'
import {corpusMeasurer} from '../../src/corpus/measurer.js'
import {designErrors} from '../../src/errors/errors.js'
import {readHints} from '../../src/hints/hint-reader.js'
import type {Hint} from '../../src/hints/hint.js'
import type {Counts, Delta} from '../../src/model/check.js'
import type {Declaration} from '../../src/model/declaration.js'
import type {Edge} from '../../src/model/edge.js'
import {mintFingerprint} from '../../src/model/fingerprint.js'
import {readComTree, stampEdges} from '../../src/identity/trees.js'
import {
  edgeStanding,
  readPairedFingerprints,
  reviveMapping,
  seenAt,
  type Mapping,
  type Revision,
  type Seen,
  type Standing,
} from '../../src/model/mapping.js'
import type {AnyNode, CssomNode, DomNode, FomNode, Measured} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'
import {readCssom} from '../../src/page/cssom-reader.js'
import {readDom} from '../../src/page/dom-reader.js'
import {readKeyedElements, type KeyedElement} from '../../src/page/keys.js'
import {readStamps} from '../../src/page/stamp-reader.js'
import {settleTarget} from '../../src/pairing/settle.js'
import {GET_DEADLINE, NO_DIALECT, PAGE_WIDTHS} from '../../src/pairing/tolerances.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import {fitUnit, readStatedSpacings} from '../../src/resolve/unit-fit.js'
import type {Edit} from '../../src/services/bench.js'
import {Measurer} from '../../src/services/measurer.js'
import {storeDbLayer, StoreDb} from '../../src/store/mapping-store.js'
import {runs} from '../../src/store/store-schema.js'
import {RegionSchema, type DesignRef, type Region, type Verdict} from '../../src/tools/schemas.js'
import {readScored} from '../../src/tools/standings.js'
import {corpusSettleServices} from './corpus-settle.js'

const CONTEXT = {project: 'p', session: 's', page: 'page', route: '/pricing'}

const FIRST_RUN = 1

const REVISION = 'r1'

export const readSides = (host: HTMLElement) => ({
  left: readComTree({stamps: readStamps({root: host}), openings: [], context: CONTEXT}),
  right: readDom({root: host}),
  styles: readCssom({element: host}),
})

const matched = (edges: readonly Edge[], fingerprints: Mapping['fingerprints']): Mapping =>
  reviveMapping({
    edges,
    standings: edges.map((edge) => ({at: edgeStanding(edge), standing: {state: 'matched', edge, runs: FIRST_RUN}})),
    revision: REVISION,
    fingerprints,
  })

export const recordRun = (host: HTMLElement): Mapping => {
  const edges = stampEdges(readStamps({root: host})).filter((edge) => edge.kind === 'com-dom')
  const mapping = matched(edges, null)
  return matched(edges, readPairedFingerprints({mapping, ...readSides(host)}))
}

export const recordKeys = (keys: readonly string[]): Mapping =>
  matched(
    keys.map((key, at) => ({
      kind: 'fom-dom',
      left: {model: 'fom', key: `${String(at)}:1`},
      right: {model: 'dom', key},
      relation: 'equivalent',
      reason: {by: 'declared'},
      confidence: 1,
      margin: 1,
      pinned: false,
      moved: null,
    })),
    null,
  )

export const recordSeen = (host: HTMLElement): Seen =>
  Object.fromEntries(
    Object.entries(readSides(host).right.byKey).flatMap(([key, node]) =>
      node.fingerprint === null ? [] : [[seenAt({model: 'dom', key}), node.fingerprint]],
    ),
  )

const collectElements = (keyed: KeyedElement, into: Map<string, HTMLElement>): void => {
  into.set(keyed.key, keyed.element)
  for (const child of keyed.children) collectElements(child, into)
}

const elementsByKey = (host: HTMLElement): ReadonlyMap<string, HTMLElement> => {
  const elements = new Map<string, HTMLElement>()
  collectElements(readKeyedElements(host), elements)
  return elements
}

export const readPairedElements = (mapping: Mapping, host: HTMLElement): readonly (HTMLElement | null)[] => {
  const elements = elementsByKey(host)
  return mapping.edges.map((edge) => elements.get(edge.right.key) ?? null)
}

export const readElementKey = (host: HTMLElement, element: HTMLElement): string => {
  const found = [...elementsByKey(host).entries()].find(([, kept]) => kept === element)
  return found?.[0] ?? ''
}

const CORPUS_TAB = 'tab_corpus'

const NONE = 0

const ONE = 1

const BOTH_EDGES = 2

const SPECIFICITY: Declaration['specificity'] = [0, 1, 0]

const FIRST_IN_ORDER = 0

export type RunBy = 'tool' | 'bench' | 'test'

export type Finding = {
  readonly design: string
  readonly page: string
  readonly kind: Hint['kind']
  readonly verdict: Delta['honoured']
  readonly observed: string | null
}

export const CHANNELS: readonly ['retext', 'padding', 'gap', 'font size', 'fill'] = [
  'retext',
  'padding',
  'gap',
  'font size',
  'fill',
]

export type Channel = (typeof CHANNELS)[number]

export type Target = {
  readonly channel: Channel
  readonly design: string
  readonly page: string | null
  readonly fact: string
}

export type RunRow = typeof runs.$inferSelect

export type Touched = {
  readonly named: string
  readonly page: string | null
  readonly departs: Finding['verdict']
  readonly subtree: readonly string[]
  readonly pageNodes: number
  readonly inside: readonly Move[]
  readonly outside: readonly Move[]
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
  readonly unpairedLeft: number
  readonly unpairedRight: number
  readonly counts: Counts
  readonly hints: Readonly<Record<string, number>>
  readonly verdict: Verdict
  readonly findings: readonly Finding[]
  readonly targets: readonly Target[]
  readonly parents: Readonly<Record<string, string>>
  readonly touched: Touched | null
  readonly gaps: readonly string[]
}

const statedText = (node: FomNode): string | null =>
  node.text === null ? null : `states the text ${JSON.stringify(node.text.content)}`

const statedSize = (node: FomNode): string | null =>
  node.text === null ? null : `states font-size ${String(node.text.typography.size)}px`

const statedPadding = (node: FomNode): string | null => {
  const padding = node.autoLayout?.padding ?? null
  if (padding === null) return null
  return `states padding ${[padding.top, padding.right, padding.bottom, padding.left].map(String).join('/')} px`
}

const statedGap = (node: FomNode): string | null => {
  const layout = node.autoLayout
  if (layout === null || layout.gap === null) return null
  return `states a ${String(layout.gap)}px gap along the ${layout.axis}`
}

const statedPaint = (node: FomNode): string | null => {
  const [paint] = node.fills
  if (paint === undefined) return null
  if (paint.layer !== 'solid') return `states a ${paint.layer} paint`
  const {color} = paint
  return `states the solid paint rgba(${[color.r, color.g, color.b, color.a].map(String).join(' ')})`
}

const STATES: Readonly<Record<Channel, (node: FomNode) => string | null>> = {
  retext: statedText,
  padding: statedPadding,
  gap: statedGap,
  'font size': statedSize,
  fill: statedPaint,
}

const PAIRED_STATES: readonly Standing['state'][] = ['matched', 'tentative']

const inDesignOrder = (node: FomNode): readonly FomNode[] => [node, ...node.children.flatMap(inDesignOrder)]

const readTargets = (input: {readonly design: Tree<FomNode>; readonly mapping: Mapping}): readonly Target[] => {
  const paired = new Map(
    input.mapping.edges.flatMap((edge) => {
      if (edge.kind !== 'fom-dom') return []
      const standing = input.mapping.at(edgeStanding(edge))
      if (standing === null || !PAIRED_STATES.includes(standing.state)) return []
      return [[edge.left.key, edge.right.key] as const]
    }),
  )
  const ordered = inDesignOrder(input.design.root)
  return CHANNELS.flatMap((channel): readonly Target[] => {
    const states = STATES[channel]
    const [first] = ordered.flatMap((node) => {
      const fact = states(node)
      return fact === null ? [] : [{design: node.key, fact}]
    })
    if (first === undefined) return []
    return [{channel, design: first.design, page: paired.get(first.design) ?? null, fact: first.fact}]
  })
}

const RUN_GAPS: readonly string[] = [
  'the design side is the recorded corpus, read through corpusDesignSource, so nothing here reaches Figma',
  'the page side is the recorded corpus, whose cssom carries background-color and color and no declaration at all',
  'a deviation is composed into the Measurer in test, because EditSchema states no declaration edit',
  'stages: the timings are the ones settleTarget wrote, so measureMs times reading a recording, not a browser',
  'unpairedRight: counted by the harness from the page tree, because no standing is kept for the page side',
  'fill: the paint kind wants a colour token and this run carries no dialect, so a repaint reports through the escape tier and never as a paint hint',
  'padding: a stated zero the page already agrees with is deliberately not emitted, so an undeviated page carries no pad hint by design and not by defect, and this run reaches the pad path only once a deviation creates one, observing nothing of the zero-area filter and nothing of the whole-inset rejection in readPad',
  'gap: the design states a 24px gap that resolves to an escape, so every gap finding here is scored by the escape tier, which compares lengths; a token amount and none are now compared by length too, and only a relation still reaches grouping, a path no run of this test takes, so a run observes nothing about whether gap reports a departure once its amount is a relation',
  'font size: the channel pairs to the page key 6, a marked-up fragment of the text run the design states, so a finding there reads the size that fragment inherits and not the size the whole run renders',
  'mixed content: readText in dom-reader joins the text nodes an element holds itself before readPageText appends the text of its children, so Hello <b>world</b> again reconstructs as Hello again world and a mixed run still reports a difference; carrying document order through the harvest is the fix and is out of scope',
  'line breaks: a container holding its own words alongside a child that holds more is read from the whole string the page reports, and that string drops the break between them, while the letter count guarding the reading counts only non-whitespace, so a reading with every letter and one space missing passes it; counting whitespace would refuse readings whose spacing the page merely collapsed differently, and where the break sat is not recoverable from what the harvest records, so this run observes nothing of a space lost that way',
  'a departure reported for an undeviated baseline is either a real departure in the recorded page or a defect in a reader, and nothing the harness measures separates the two, only a reader of this record can; the prior leans to a reader defect, because the page was recorded from a build of this design and the corpus claims no disagreement anywhere, its matched, error and spurious columns rating the pairing and never the page against the design',
  'corpus fixture chal1-figma-div-dom.json holds two dom rows with no all field, which the row schema now requires, and no test in this suite loads that fixture, so the suite gates green over a fixture a reader of it would find invalid',
  'a padding deviation perturbs the solve as well, 41 edges down to 40 with one node stranded, so each scenario holding its own baseline is what keeps the stores apart, not a deviation leaving the pairing alone',
]

export type Restyle = {
  readonly key: string
  readonly property: string
  readonly value: string
  readonly moves: 'inset' | 'spread' | 'none'
  readonly by: number
}

export type Deviation = {readonly edit: Edit} | {readonly restyle: Restyle}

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

const restyledDom = (tree: Tree<DomNode>, restyle: Restyle): Tree<DomNode> => {
  const byKey: Record<string, DomNode> = {}
  const grow = (node: DomNode): DomNode => {
    const children = (node.key === restyle.key ? movedChildren(node, restyle) : node.children).map(grow)
    const grown: DomNode = {...node, children}
    byKey[node.key] = grown
    return grown
  }
  return {root: grow(tree.root), byKey}
}

const LONGHANDS_OF_SHORTHAND: Readonly<Record<string, readonly string[]>> = {
  padding: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'],
}

const computedProperties = (restyle: Restyle): Readonly<Record<string, string>> =>
  Object.fromEntries(
    [restyle.property, ...(LONGHANDS_OF_SHORTHAND[restyle.property] ?? [])].map((property) => [
      property,
      restyle.value,
    ]),
  )

const restyledCssom = (tree: Tree<CssomNode>, restyle: Restyle): Tree<CssomNode> => {
  const held = tree.byKey[restyle.key]
  if (held === undefined) return tree
  const grown: CssomNode = {
    ...held,
    declarations: [
      ...held.declarations,
      {
        property: restyle.property,
        value: restyle.value,
        authored: restyle.value,
        specificity: SPECIFICITY,
        order: FIRST_IN_ORDER,
      },
    ],
    properties: {...held.properties, ...computedProperties(restyle)},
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

const countHints = (hints: readonly Hint[]): Readonly<Record<string, number>> =>
  hints.reduce<Record<string, number>>((held, hint) => ({...held, [hint.kind]: (held[hint.kind] ?? NONE) + ONE}), {})

export type RunInput = {
  readonly route: string
  readonly design: DesignRef
  readonly by: RunBy
}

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
    stated,
    hints: input.hints,
    observed: input.observed,
    pairs: input.mapping.edges,
    region: input.region,
  }
}

const runDesign = (input: RunInput) =>
  Effect.gen(function* () {
    const db = yield* StoreDb
    const settled = yield* settleTarget({
      session: SessionId.make('ses_corpus'),
      design: input.design,
      document: null,
      page: {route: input.route, tab: CORPUS_TAB},
      region: null,
      widths: PAGE_WIDTHS,
      deadline: GET_DEADLINE,
    })
    const design = settled.design
    if (design === null)
      return yield* Effect.fail(
        designErrors.SOURCE_UNREACHABLE({ref: `${input.design.file} ${input.design.node} at ${input.route}`}),
      )
    const region = RegionSchema.parse({model: 'fom', key: design.root.key})
    const mapping = settled.value
    const page = settled.page
    const cssom = settled.cssom
    const measured: readonly Measured[] =
      page === null || cssom === null
        ? []
        : [{width: Math.round(page.root.box.w), dom: page, cssom, stamps: settled.stamps}]
    const [first] = measured
    const hints =
      page === null
        ? []
        : readHints({
            design,
            page,
            cssom,
            mapping,
            dialect: NO_DIALECT,
            resolver: ladderResolver,
            unit: fitUnit(readStatedSpacings(design)),
            region,
          })
    const deltas =
      first === undefined
        ? []
        : deltaMachine(deltaInput({design, page: first, mapping, hints, observed: measured, region}), null).deltas
    const scored = readScored({mapping, complete: settled.complete, deltas})
    const row = (yield* db
      .select()
      .from(runs)
      .where(eq(runs.id, Number(mapping.revision))))[0]
    if (row === undefined) return yield* Effect.fail(designErrors.STORE({detail: 'no run row names this revision'}))
    const taken = new Set(mapping.edges.map((edge) => edge.right.key))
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
      matched: standing(mapping, 'matched'),
      tentative: standing(mapping, 'tentative'),
      lost: standing(mapping, 'lost'),
      orphan: standing(mapping, 'orphan'),
      unpairedLeft: Object.keys(design.byKey).length - mapping.edges.length,
      unpairedRight: page === null ? NONE : Object.keys(page.byKey).filter((key) => !taken.has(key)).length,
      counts: scored.counts.current,
      hints: countHints(hints),
      verdict: coverageScorer.verdict(scored),
      findings: deltas
        .map((delta): Finding => ({
          design: delta.pair.left.key,
          page: delta.pair.right.key,
          kind: delta.hint.kind,
          verdict: delta.honoured,
          observed: delta.observed,
        }))
        .toSorted((one, other) =>
          `${one.design}|${one.page}|${one.kind}`.localeCompare(`${other.design}|${other.page}|${other.kind}`),
        ),
      targets: readTargets({design, mapping}),
      parents: pageParents(page),
      touched: null,
      gaps: RUN_GAPS,
    } satisfies RunRecord
  })

export type Scenario = {
  readonly named: string
  readonly deviation: Deviation
  readonly departs: Finding['verdict']
}

export type Differential = {
  readonly named: string
  readonly baseline: RunRecord
  readonly deviated: RunRecord
}

const runIn = (input: {
  readonly project: string
  readonly directory: string
  readonly run: RunInput
  readonly deviation: Deviation | null
}) => {
  const services = Layer.merge(
    corpusSettleServices({project: input.project, directory: input.directory}),
    storeDbLayer(join(input.directory, 'store')).pipe(Layer.provide(NodeFileSystem.layer)),
  )
  return runDesign(input.run).pipe(
    Effect.provideService(Measurer, deviatedMeasurer(input.deviation)),
    Effect.provide(services),
    Effect.scoped,
  )
}

export const baselineDesign = (input: {
  readonly project: string
  readonly directory: string
  readonly run: RunInput
}): Promise<RunRecord> => Effect.runPromise(runIn({...input, deviation: null}).pipe(Effect.orDie))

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
        const baseline = yield* runIn({project: input.project, directory, run: input.run, deviation: null})
        input.keep?.(`${scenario.named} baseline`, baseline)
        const settled = yield* runIn({
          project: input.project,
          directory,
          run: input.run,
          deviation: scenario.deviation,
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
  readonly kind: Hint['kind']
  readonly before: string | null
  readonly after: string | null
  readonly verdict: Finding['verdict'] | null
}

const stated = (finding: Finding): string => `${finding.verdict}:${finding.observed ?? 'unstated'}`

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

const deviatedPage = (deviation: Deviation): string | null => {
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
    inside: moves.filter((move) => within.has(move.page)),
    outside: moves.filter((move) => !within.has(move.page)),
  }
}

const movedLine = (where: string, move: Move): string =>
  `  ${where} ${move.design}/${move.page} ${move.kind}: ${move.before ?? 'none'} -> ${move.after ?? 'none'}`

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
    `solve edges=${record.edges} matched=${record.matched} tentative=${record.tentative} lost=${record.lost} orphan=${record.orphan} unpaired=${record.unpairedLeft}/${record.unpairedRight} complete=${String(record.complete)}`,
    `scored much=${record.counts.much} noticeably=${record.counts.noticeably} pins=${record.counts.pins} other=${record.counts.other}`,
    `hints ${Object.entries(record.hints)
      .map(([kind, count]) => `${kind}=${count}`)
      .join(' ')}`,
    ...record.findings.map(
      (finding) => `  finding ${finding.design}/${finding.page} ${finding.kind}: ${stated(finding)}`,
    ),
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
