import type {Ref} from '../model/ref.js'
import type {Edge} from '../model/edge.js'
import type {Tree} from '../model/tree.js'
import type {Delta} from '../model/check.js'
import type {Escape} from '../hints/escape.js'
import type {DomNode} from '../model/nodes.js'
import type {Revision} from '../model/mapping.js'
import type {Expressible} from './expressible.js'
import type {WidthRun} from '../page/intervals.js'
import {type Hint, HintSchema} from '../hints/hint.js'
import {movedTo, readDisplaced} from '../check/displaced.js'
import type {
  Behind,
  Cause,
  Looked,
  LookedArtwork,
  LookedDifference,
  LookedPair,
  LookedText,
  PairBehind,
  PairingBehind,
  Pictured,
  PicturesKept,
  PixelEvidence,
  PlacedAt,
  ReadingAt,
  ReadingGroup,
  Said,
  SourcedTarget,
  Weighs,
} from './schemas.js'

const NOTHING = 0

const VIOLATED: Delta['honoured'] = 'violated'

const PAIRED = '\u0000'

const UNCOMPARED = 'the two pictures were not compared, so nothing was cropped for this finding'

const UNPICTURED = 'the pair this finding stands at was not among the pairs the comparison read, so it carries no crop'

type AtInterval = {
  readonly interval: WidthRun
  readonly width: number
  readonly hints: readonly Hint[]
  readonly deltas: readonly Delta[]
}

const pairedEdges = (pairs: readonly Edge[]): ReadonlyMap<string, Edge> => {
  const held = new Map<string, Edge>()
  for (const edge of pairs) if (edge.kind === 'fom-dom') held.set(`${edge.left.key}${PAIRED}${edge.right.key}`, edge)
  return held
}

const outranks = (one: Edge, other: Edge): boolean =>
  other.confidence > one.confidence || (other.confidence === one.confidence && other.margin > one.margin)

const namedEdges = (named: readonly Edge[]): ReadonlyMap<string, Edge> => {
  const held = new Map<string, Edge>()
  for (const edge of named) {
    if (edge.kind !== 'fom-src') continue
    const standing = held.get(edge.left.key)
    if (standing === undefined || outranks(standing, edge)) held.set(edge.left.key, edge)
  }
  return held
}

const pairBehind = (edge: Edge | undefined): PairBehind | null => {
  if (edge === undefined) return null
  const {confidence, margin} = edge
  return edge.reason.by === 'carried'
    ? {read: 'carried', through: edge.reason.from, confidence, margin}
    : {read: 'scored', by: edge.reason.by, confidence, margin}
}

const pairingBehind = (input: {readonly page: Edge | undefined; readonly source: Edge | undefined}): PairingBehind => ({
  page: pairBehind(input.page),
  source: pairBehind(input.source),
})

const UNTARGETED =
  'this finding names no page node at all, so there was nothing to look a source place up by and this run looked none up: where in the source to fix it is not established here, rather than merely absent'

const UNSOUGHT =
  'a source place is looked up for the page node of each statement the page was found to depart from, and no such statement names this page node, so this run looked none up for it: where in the source to fix it is not established here, rather than merely absent'

export const placedAtTheNode = (input: {
  readonly target: Ref | null
  readonly places: ReadonlyMap<string, SourcedTarget>
}): PlacedAt => {
  const {target} = input
  if (target === null) return {placed: 'untargeted', reason: UNTARGETED}
  const found = input.places.get(target.key)
  if (found === undefined) return {placed: 'unsought', target, reason: UNSOUGHT}
  if (found.unread !== null) return {placed: 'unread', target, component: found.component, reason: found.unread}
  if (found.source === null) return {placed: 'unresolved', target, component: found.component}
  return {placed: 'source', target, source: found.source, component: found.component}
}

const placedAt = (input: {readonly hint: Hint; readonly places: ReadonlyMap<string, SourcedTarget>}): PlacedAt =>
  placedAtTheNode({target: 'target' in input.hint ? input.hint.target : null, places: input.places})

const namesTheNode = (input: {
  readonly difference: LookedDifference
  readonly design: string
  readonly page: string | null
}): boolean =>
  input.difference.design?.key === input.design && (input.page === null || input.difference.target?.key === input.page)

const sayUncompared = (unread: Looked['unread']): string =>
  unread.length === NOTHING
    ? UNCOMPARED
    : `${UNCOMPARED}: ${unread.map((one) => `${one.level} at ${one.at?.key ?? 'nowhere'}: ${one.reason}`).join('; ')}`

const namesThePair = (
  one: {readonly design: Ref; readonly target: Ref},
  at: {readonly design: string; readonly page: string | null},
): boolean => one.design.key === at.design && (at.page === null || one.target.key === at.page)

const whatThePicturesHold = (input: {
  readonly looked: Looked
  readonly design: string
  readonly page: string | null
}): Pictured => {
  if (input.looked.compared === null) {
    const cut = input.looked.sides.find((one) => namesThePair(one, input))
    return cut?.pictures ?? {pictured: 'unread', reason: sayUncompared(input.looked.unread)}
  }
  const held = input.looked.pairs.find((one) => namesThePair(one, input))
  if (held !== undefined) return held.pictures
  const left = input.looked.unweighed.find((one) => namesThePair(one, input))
  return left?.pictures ?? {pictured: 'unread', reason: UNPICTURED}
}

const sayNothingWasWeighedAtTheNode = (input: {
  readonly excluded: number
  readonly text: LookedText
  readonly artwork: LookedArtwork
}): string =>
  `every one of the ${String(input.excluded)} pixels this pair covers was left out of the comparison, so the pixel channel weighed none of them here and this reading neither reports a difference nor rules one out. What text covers: ${input.text.reason} What artwork covers: ${input.artwork.reason}`

const UNPAIRED_IN_THE_COMPARISON =
  'the pair this finding stands at was not among the pairs the comparison read, so the pixel channel weighed none of this node and this reading neither reports a difference here nor rules one out'

const sayAnotherDesignNodeWasWeighedThere = (design: readonly string[]): string =>
  `the comparison weighed the pixels this page node covers under ${design.join(', ')}, which the design pairs to the same page node, and read no pair at this design node, so the pixel channel weighed none of this node and this reading neither reports a difference here nor rules one out`

const sayTheDifferenceWasNotToldFromChance = (pair: {readonly pixels: number; readonly differing: number}): string =>
  `the comparison weighed ${String(pair.pixels)} pixels of this pair and ${String(pair.differing)} of them differ, and no difference it reports names this node: what it found here was not dense enough against the difference across the whole region it compared to be told from chance, so this reading neither reports a difference here nor rules one out`

const sayNoPixelOfItWasWeighed = (excluded: number | null): string =>
  excluded === null
    ? 'the comparison read a pair at this node and weighed no pixel of it, and it could not read which pixels text or artwork covers, so it cannot say how many of them it left out: this reading neither reports a difference here nor rules one out'
    : 'the comparison read a pair at this node, weighed no pixel of it and left none of it out, so the pair covers no pixel there was anything to weigh in: this reading neither reports a difference here nor rules one out'

const whatThePixelsSaw = (input: {
  readonly looked: Looked
  readonly design: string
  readonly page: string | null
}): PixelEvidence => {
  const pictures = whatThePicturesHold(input)
  const {compared} = input.looked
  if (compared === null) return {saw: 'unread', unread: [...input.looked.unread], pictures}
  const seen = input.looked.differences.filter((difference) =>
    namesTheNode({difference, design: input.design, page: input.page}),
  )
  if (seen.length > NOTHING) return {saw: 'differences', differences: seen, pictures}
  const pair = input.looked.pairs.find((one) => namesThePair(one, input))
  if (pair === undefined) {
    const {page} = input
    const weighed =
      page === null
        ? []
        : input.looked.pairs.filter((one) => one.target.key === page && one.design.key !== input.design)
    const reason =
      weighed.length === NOTHING
        ? UNPAIRED_IN_THE_COMPARISON
        : sayAnotherDesignNodeWasWeighedThere(weighed.map((one) => one.design.key))
    return {saw: 'unweighed', pixels: NOTHING, reason, pictures}
  }
  if (pair.pixels > NOTHING) {
    if (pair.differing === NOTHING) return {saw: 'nothing', pictures}
    return {
      saw: 'undistinguished',
      pixels: pair.pixels,
      differing: pair.differing,
      reason: sayTheDifferenceWasNotToldFromChance(pair),
      pictures,
    }
  }
  const {excluded} = pair
  if (excluded === null || excluded === NOTHING)
    return {saw: 'unweighed', pixels: NOTHING, reason: sayNoPixelOfItWasWeighed(excluded), pictures}
  return {
    saw: 'excluded',
    excluded,
    pixels: NOTHING,
    reason: sayNothingWasWeighedAtTheNode({excluded, text: compared.text, artwork: compared.artwork}),
    pictures,
  }
}

const THE_STATED_NODE = '<the stated design node of the reading>'

export const behindTheReadings = (input: {
  readonly held: {readonly mapping: {readonly revision: Revision}} | null
  readonly route: string
  readonly region: string
}): Behind | null => {
  const {held} = input
  if (held === null) return null
  const revision = String(held.mapping.revision)
  const route = input.route
  const inThisRegion = `region == ${JSON.stringify(input.region)}`
  return {
    ballots: {from: 'ballots', route, revision, where: `leftKey == ${THE_STATED_NODE}`},
    assets: {from: 'assets', route, revision, where: `picturedNode == ${THE_STATED_NODE} && ${inThisRegion}`},
    findings: {from: 'findings', route, revision, where: inThisRegion},
    unexplained: {from: 'unexplained', route, revision, where: inThisRegion},
  }
}

const picturedTheNode = (input: {readonly looked: Looked; readonly design: string}): boolean =>
  [...input.looked.pairs, ...input.looked.sides, ...input.looked.unweighed].some(
    (one) => one.design.key === input.design && one.pictures.pictured !== 'unread',
  )

const picturesKept = (input: {
  readonly design: string
  readonly paired: boolean
  readonly looked: Looked
}): PicturesKept => {
  if (!input.paired) return {kept: 'none'}
  return {kept: 'asked', took: picturedTheNode({looked: input.looked, design: input.design}) ? 'fresh' : 'stored'}
}

const saidBy = (delta: Delta): Said => {
  const {address, pair} = delta
  return {
    answered: 'scored',
    page: pair.right,
    cover: pair.cover === undefined ? undefined : {...pair.cover, scope: 'member'},
    address: address.names === 'unit' ? {...address, members: [...address.members]} : address,
    stands: delta.stands,
    verdict: delta.honoured,
    observed: delta.observed,
  }
}

const pairedAt = (hint: Hint): string | null =>
  'target' in hint ? `${hint.design.key}${PAIRED}${hint.target.key}` : null

const saidAbsent = (input: {readonly hint: Hint; readonly paired: ReadonlyMap<string, Edge>}): Said => {
  const named = pairedAt(input.hint)
  if (named === null) return {answered: 'absent', because: 'untargeted'}
  return {answered: 'absent', because: input.paired.has(named) ? 'unscored' : 'unpaired'}
}

type Stated = Omit<ReadingAt, 'interval' | 'widths'>

type Read = {readonly interval: WidthRun; readonly width: number}

type Over = {readonly interval: WidthRun; readonly widths: readonly number[]}

const ADJACENT = 1

const LAST = -1

const sameInterval = (one: WidthRun, other: WidthRun): boolean => one.from === other.from && one.to === other.to

const lowestFirst = (one: number, other: number): number => one - other

const runsHeldOver = (read: readonly Read[]): readonly Over[] => {
  const held: {interval: WidthRun; widths: number[]}[] = []
  for (const one of [...read].toSorted((left, right) => left.interval.from - right.interval.from)) {
    const standing = held.at(LAST)
    if (standing !== undefined && sameInterval(one.interval, standing.interval)) standing.widths.push(one.width)
    else if (standing !== undefined && one.interval.from === standing.interval.to + ADJACENT) {
      standing.interval = {...standing.interval, to: one.interval.to, toEdge: one.interval.toEdge}
      standing.widths.push(one.width)
    } else held.push({interval: one.interval, widths: [one.width]})
  }
  return held.map((one) => ({interval: one.interval, widths: one.widths.toSorted(lowestFirst)}))
}

const unnamed = (hint: Hint): hint is Escape =>
  hint.kind === 'escape' && hint.states.authored === 'nothing-nameable' && hint.built.authored === 'nothing-nameable'

const NO_AUTHORED_NAME =
  'the check found a difference and the reader found no authored name on either side, so this hint names what the design states and no name the project has for it'

export const readViolations = (deltas: readonly Delta[]): Expressible => {
  const violated = deltas.filter((delta) => delta.honoured === VIOLATED)
  return {
    hints: violated.map((delta) => delta.hint),
    unexpressible: violated.flatMap((delta) => {
      const {hint} = delta
      if (!unnamed(hint)) return []
      const {kind, design, target, refused} = hint
      return [{kind, design, target, refused, statedPx: delta.statedPx ?? null, reason: NO_AUTHORED_NAME}]
    }),
  }
}

const statedAt = (input: {
  readonly at: AtInterval
  readonly pairs: readonly Edge[]
  readonly paired: ReadonlyMap<string, Edge>
  readonly sources: ReadonlyMap<string, Edge>
  readonly places: ReadonlyMap<string, SourcedTarget>
  readonly pixels: Looked
  readonly dom: Tree<DomNode> | null
}): readonly Stated[] => {
  const {at, paired, places, sources} = input
  const scored = new Map<Hint, readonly Delta[]>()
  for (const delta of at.deltas) scored.set(delta.hint, [...(scored.get(delta.hint) ?? []), delta])
  return at.hints.flatMap((hint): readonly Stated[] => {
    if (!HintSchema.safeParse(hint).success) return []
    const design = 'design' in hint ? hint.design : null
    if (design === null) return []
    const place = placedAt({hint, places})
    const source = sources.get(design.key)
    const common = {design, stated: design, displaced: null, hint, place}
    const deltas = scored.get(hint)
    if (deltas === undefined) {
      const named = pairedAt(hint)
      const pixels = whatThePixelsSaw({looked: input.pixels, design: design.key, page: null})
      return [
        {
          ...common,
          says: saidAbsent({hint, paired}),
          pairing: pairingBehind({page: named === null ? undefined : paired.get(named), source}),
          pixels,
          assets: picturesKept({design: design.key, paired: false, looked: input.pixels}),
        },
      ]
    }
    return deltas.map((delta) => {
      const displaced = readDisplaced({
        at: {design, page: delta.pair.right},
        read: {pixels: input.pixels, dom: input.dom, pairs: input.pairs},
      })
      const drawsWhatTheDesignStates = delta.honoured !== VIOLATED
      const mover = drawsWhatTheDesignStates ? movedTo(displaced) : null
      const pixels = whatThePixelsSaw({looked: input.pixels, design: design.key, page: delta.pair.right.key})
      return {
        ...common,
        design: mover?.design ?? design,
        displaced,
        says: saidBy(delta),
        pairing: pairingBehind({page: delta.pair, source}),
        pixels,
        assets: picturesKept({design: design.key, paired: true, looked: input.pixels}),
      }
    })
  })
}

export const readEveryReading = (input: {
  readonly intervals: readonly AtInterval[]
  readonly pairs: readonly Edge[]
  readonly named: readonly Edge[]
  readonly places: readonly SourcedTarget[]
  readonly pixels: Looked
  readonly dom: Tree<DomNode> | null
}): readonly ReadingAt[] => {
  const paired = pairedEdges(input.pairs)
  const sources = namedEdges(input.named)
  const places = new Map(input.places.map((place) => [place.target.key, place] as const))
  const held = new Map<string, {readonly stated: Stated; readonly read: Read[]}>()
  for (const at of input.intervals)
    for (const stated of statedAt({...input, at, paired, sources, places})) {
      const named = JSON.stringify(stated)
      const standing = held.get(named)
      const read = {interval: at.interval, width: at.width}
      if (standing === undefined) held.set(named, {stated, read: [read]})
      else standing.read.push(read)
    }
  return [...held.values()].flatMap(({read, stated}) => runsHeldOver(read).map((over) => ({...stated, ...over})))
}

const NAMED_ELSEWHERE: readonly string[] = ['kind', 'target', 'design']

const CARRIED_BY_THE_PLACE: readonly string[] = ['variable']

const READ_FROM_THE_PAGE: readonly string[] = [
  'arranges',
  'authored',
  'built',
  'builds',
  'departure',
  'difference',
  'discriminates',
  'holds',
  'layer',
  'parent',
  'read',
  'refused',
  'renders',
]

const READ_FROM_THE_PAGE_WITHIN: Readonly<Record<string, readonly string[]>> = {typeface: ['asks', 'draws']}

const isBody = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const withoutWhatThePageRendersWithin = (body: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(body).map(([name, value]) => {
      const elsewhere = READ_FROM_THE_PAGE_WITHIN[name]
      if (elsewhere === undefined || !isBody(value)) return [name, value] as const
      return [
        name,
        Object.fromEntries(Object.entries(value).filter(([within]) => !elsewhere.includes(within))),
      ] as const
    }),
  )

const bodyWithout = (hint: Hint, elsewhere: readonly string[]): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(hint)
      .filter(([name]) => !elsewhere.includes(name))
      .toSorted(([one], [other]) => one.localeCompare(other)),
  )

const READ_AS_THE_CAUSE: readonly string[] = [...NAMED_ELSEWHERE, ...CARRIED_BY_THE_PLACE]

const READ_AS_THE_STATEMENT: readonly string[] = [...READ_AS_THE_CAUSE, ...READ_FROM_THE_PAGE]

export const statedBy = (hint: Hint): Record<string, unknown> => bodyWithout(hint, READ_AS_THE_CAUSE)

export const statedByTheDesign = (hint: Hint): Record<string, unknown> =>
  withoutWhatThePageRendersWithin(bodyWithout(hint, READ_AS_THE_STATEMENT))

const readAnswer = (says: Said): Cause['answer'] =>
  says.answered === 'absent'
    ? {answered: 'absent', because: says.because}
    : {answered: 'scored', verdict: says.verdict, observed: says.observed}

const readCause = (reading: {readonly hint: Hint; readonly says: Said}): Cause => ({
  kind: reading.hint.kind,
  states: statedBy(reading.hint),
  answer: readAnswer(reading.says),
})

export const causeOfDelta = (delta: Delta): Cause => readCause({hint: delta.hint, says: saidBy(delta)})

const WEIGHED_AT_THE_PAIR: readonly PixelEvidence['saw'][] = ['differences', 'nothing', 'undistinguished']

const EXCLUDED_AT_THE_PAIR: readonly PixelEvidence['saw'][] = ['excluded']

const NOTHING_WEIGHED =
  'the pixel pass weighed no pixel at any pair this cause was read at and left no pixel of one out of itself either, so how much of the picture this cause covers is not established here and the order it sits in rests on nothing it saw'

const WEIGHED_BY_WHAT_WAS_EXCLUDED =
  'the pixel pass weighed no pixel at any pair this cause was read at because the boxes of text-bearing nodes covered every one of them, so this cause is weighed by the area the comparison left out of itself instead: excluded says how much of the picture the cause covers and never that a pixel of it was compared, and no difference here is either reported or ruled out'

const pairsReadAt = (input: {
  readonly seen: readonly ReadingAt[]
  readonly pixels: Looked
  readonly saw: readonly PixelEvidence['saw'][]
}): ReadonlyMap<string, LookedPair> => {
  const held = new Map<string, LookedPair>()
  for (const reading of input.seen) {
    if (reading.says.answered !== 'scored') continue
    if (!input.saw.includes(reading.pixels.saw)) continue
    const page = reading.says.page.key
    const pair = input.pixels.pairs.find((one) => one.design.key === reading.stated.key && one.target.key === page)
    if (pair !== undefined) held.set(`${reading.stated.key}${PAIRED}${page}`, pair)
  }
  return held
}

const weighedBy = (input: {readonly seen: readonly ReadingAt[]; readonly pixels: Looked}): Weighs => {
  const weighed = [...pairsReadAt({...input, saw: WEIGHED_AT_THE_PAIR}).values()]
  const pixels = weighed.reduce((sum, pair) => sum + pair.pixels, NOTHING)
  if (pixels > NOTHING)
    return {
      weighed: 'pixels',
      pairs: weighed.length,
      pixels,
      differing: weighed.reduce((sum, pair) => sum + pair.differing, NOTHING),
    }
  const left = [...pairsReadAt({...input, saw: EXCLUDED_AT_THE_PAIR}).values()]
  const excluded = left.reduce((sum, pair) => sum + (pair.excluded ?? NOTHING), NOTHING)
  if (excluded === NOTHING) return {weighed: 'none', reason: NOTHING_WEIGHED}
  return {weighed: 'excluded', pairs: left.length, excluded, reason: WEIGHED_BY_WHAT_WAS_EXCLUDED}
}

const VIOLATED_FIRST = 0

const ADVISORY_NEXT = 1

const ABSENT_NEXT = 2

const HONOURED_LAST = 3

const SAME = 0

const rankOfAnswer = (answer: Cause['answer']): number => {
  if (answer.answered === 'absent') return ABSENT_NEXT
  if (answer.verdict === 'violated') return VIOLATED_FIRST
  return answer.verdict === 'advisory' ? ADVISORY_NEXT : HONOURED_LAST
}

const SAW_IT_DIFFER = 0

const COVERS_WHAT_WAS_EXCLUDED = 1

const SAW_NOTHING_DIFFER = 2

const SAW_NOTHING_AT_ALL = 3

const rankOfWeight = (weighs: Weighs): number => {
  if (weighs.weighed === 'none') return SAW_NOTHING_AT_ALL
  if (weighs.weighed === 'excluded') return COVERS_WHAT_WAS_EXCLUDED
  return weighs.differing > NOTHING ? SAW_IT_DIFFER : SAW_NOTHING_DIFFER
}

const readDiffering = (weighs: Weighs): number => (weighs.weighed === 'pixels' ? weighs.differing : NOTHING)

const readWeighed = (weighs: Weighs): number => (weighs.weighed === 'pixels' ? weighs.pixels : NOTHING)

const readExcluded = (weighs: Weighs): number => (weighs.weighed === 'excluded' ? weighs.excluded : NOTHING)

const firstToFix = (one: ReadingGroup, other: ReadingGroup): number => {
  const byAnswer = rankOfAnswer(one.cause.answer) - rankOfAnswer(other.cause.answer)
  if (byAnswer !== SAME) return byAnswer
  const byWeight = rankOfWeight(one.weighs) - rankOfWeight(other.weighs)
  if (byWeight !== SAME) return byWeight
  const byDiffering = readDiffering(other.weighs) - readDiffering(one.weighs)
  if (byDiffering !== SAME) return byDiffering
  const byExcluded = readExcluded(other.weighs) - readExcluded(one.weighs)
  return byExcluded === SAME ? readWeighed(other.weighs) - readWeighed(one.weighs) : byExcluded
}

export const groupedByCause = (input: {
  readonly readings: readonly ReadingAt[]
  readonly pixels: Looked
}): readonly ReadingGroup[] => {
  const held = new Map<string, {readonly cause: Cause; readonly seen: ReadingAt[]}>()
  for (const reading of input.readings) {
    const cause = readCause(reading)
    const named = JSON.stringify(cause)
    const standing = held.get(named)
    if (standing === undefined) held.set(named, {cause, seen: [reading]})
    else standing.seen.push(reading)
  }
  return [...held.values()]
    .map((group) => ({...group, weighs: weighedBy({seen: group.seen, pixels: input.pixels})}))
    .toSorted(firstToFix)
}
