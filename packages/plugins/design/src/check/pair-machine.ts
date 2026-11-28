export * as PairMachine from './pair-machine.js'
import {groupBy, keyBy, uniqBy} from 'es-toolkit'
import type {Box, DesignNode} from '../model/design.js'
import {walkTree} from '../model/tree-machine.js'
import {BoxMachine} from '../geometry/box-machine.js'
import {TextMachine} from '../geometry/text-machine.js'
import type {Tolerances} from '../tolerances.js'
import {walkIds, type Cssom, type IdNode} from './id-tree-machine.js'

export type Element = {
  readonly id: string
  readonly path: string
  readonly box: Box
  readonly text: string
  readonly kids: number
  readonly img: boolean
  readonly tag: string
  readonly classes: readonly string[]
  readonly cssom: Cssom | undefined
  readonly sole: Sole | undefined
  readonly wrapper: {readonly box: Box; readonly sole: Sole} | undefined
  readonly chain: readonly string[]
}

type Sole = {readonly box: Box; readonly cssom: Cssom | undefined}

type Entry = {readonly node: DesignNode; readonly parent: DesignNode | null; readonly depth: number; readonly box: Box}

export type Candidate = {readonly path: string; readonly score: number}

export type Pick = {
  readonly path: string
  readonly score: number
  readonly margin: number
  readonly candidates: readonly Candidate[]
}

type Scored = {readonly path: string; readonly score: number; readonly layers: Layers}

type Layers = {readonly dom: number; readonly src: number; readonly cssom: number}

type Anchor = {readonly node: DesignNode; readonly path: string}

export type Ballot = Layers & {
  readonly node: string
  readonly candidate: string
  readonly path: string
  readonly total: number
  readonly won: boolean
}

export type Pin = {readonly node: string; readonly path: string; readonly margin: number}

type Vote = {
  readonly pairs: Readonly<Record<string, Pick>>
  readonly holders: Readonly<Record<string, readonly string[]>>
}

type World = {
  readonly elements: readonly Element[]
  readonly byPath: Readonly<Record<string, Element>>
  readonly parents: Readonly<Record<string, DesignNode | null>>
  readonly implied: readonly string[]
  readonly entries: readonly Entry[]
  readonly rules: Tolerances
}

export type Paired = {
  readonly pairs: Readonly<Record<string, Pick>>
  readonly ties: Readonly<Record<string, readonly Candidate[]>>
  readonly ballots: readonly Ballot[]
}

type Walk = Vote & {readonly ties: Readonly<Record<string, readonly Candidate[]>>; readonly ballots: readonly Ballot[]}

const SKIPPED_TAGS = [
  'script',
  'style',
  'path',
  'g',
  'defs',
  'use',
  'lineargradient',
  'stop',
  'circle',
  'rect',
  'line',
  'polyline',
  'polygon',
  'clippath',
]
const LEAF_SHAPES = ['RECTANGLE', 'VECTOR', 'ELLIPSE']
const IMAGE_TAGS = ['img', 'svg']

export function pairNodes(input: {
  readonly root: DesignNode
  readonly ids: IdNode
  readonly pins: readonly Pin[]
  readonly rules: Tolerances
}): Paired {
  const {rules} = input
  const elements = readElements(input.ids)
  const entries = walkTree(input.root).map(({node, parent, depth}) => ({node, parent, depth, box: designBox(node)}))
  const world: World = {
    elements,
    byPath: keyBy(elements, (element) => element.path),
    parents: Object.fromEntries(entries.map(({node, parent}) => [node.id, parent])),
    implied: entries.flatMap(({node}) => (node.implied === true ? [node.id] : [])),
    entries,
    rules,
  }
  const order = entries
    .filter(({box}) => box.w > 0 && box.h > 0)
    .toSorted((a, b) => a.depth - b.depth || BoxMachine.area(b.box) - BoxMachine.area(a.box))
  const seated = input.pins.reduce<Vote>(
    (vote, pin) => pair(vote, pin.node, {path: pin.path, score: 1, margin: 1, candidates: []}),
    {pairs: {}, holders: {}},
  )
  const pinned = keyBy(input.pins, (pin) => pin.node)
  const held = order.reduce(
    (state: {vote: Vote; kept: readonly string[]}, entry) => {
      const pin = pinned[entry.node.id]
      if (pin === undefined) return state
      if (holds(world, state.vote, entry, pin)) return {...state, kept: [...state.kept, entry.node.id]}
      return {...state, vote: release(state.vote, entry.node.id, pin.path)}
    },
    {vote: seated, kept: []},
  )
  const walked = order.reduce<Walk>(
    (state, entry) => (held.kept.includes(entry.node.id) ? state : step(world, state, entry)),
    {...held.vote, ties: {}, ballots: []},
  )
  return {pairs: walked.pairs, ties: walked.ties, ballots: walked.ballots}
}

function step(world: World, state: Walk, entry: Entry): Walk {
  const heldPick = heldText(world, state, entry)
  if (heldPick !== null) return {...state, ...pair(state, entry.node.id, {...heldPick, candidates: []})}
  const scored = rivals(world, state, entry)
  const voted = pickBest(scored, world.rules)
  const pick = voted !== null && sharesParent(world, state, entry, voted.path) ? null : voted
  const won = pick === null ? null : winning(world, state, entry, scored, pick)
  if (won !== null) return wonStep(world, state, entry, scored, won)
  return lostStep(world, state, entry, scored, pick)
}

function wonStep(
  world: World,
  state: Walk,
  entry: Entry,
  scored: readonly Scored[],
  won: {readonly pick: Pick; readonly ordered: string | null},
): Walk {
  const painted = paintedTwin(world, won.pick, scored, entry.node)
  const outer = painted === won.pick.path ? outermostTwin(world, won.pick, scored, entry.node) : painted
  const holding = won.ordered ?? holdingTwin(world, entry, won.pick, scored, outer)
  const chosen = {...won.pick, path: glyphHolder(world, state, entry.node, holding)}
  return {
    ...state,
    ...pair(state, entry.node.id, chosen),
    ballots: [...state.ballots, ...ballots(world, entry.node.id, scored, chosen.path)],
  }
}

function lostStep(world: World, state: Walk, entry: Entry, scored: readonly Scored[], pick: Pick | null): Walk {
  const inherited = sameBoxParent(state, entry, world.rules)
  const tied = pick !== null && pick.score >= world.rules.figmaPair.threshold
  const moved = !tied && inherited === undefined ? displaced(world, state, entry, scored) : null
  if (moved !== null) return moved
  const withBallots = {...state, ballots: [...state.ballots, ...ballots(world, entry.node.id, scored, null)]}
  const withTies =
    tied && pick !== null
      ? {...withBallots, ties: {...withBallots.ties, [entry.node.id]: pick.candidates}}
      : withBallots
  if (inherited === undefined) return withTies
  return {...withTies, ...pair(withTies, entry.node.id, {...inherited, candidates: []})}
}

function taken(vote: Vote, path: string): boolean {
  return (vote.holders[path] ?? []).length > 0
}

function pair(vote: Vote, node: string, pick: Pick): Vote {
  return {
    pairs: {...vote.pairs, [node]: pick},
    holders: {...vote.holders, [pick.path]: [...(vote.holders[pick.path] ?? []).filter((each) => each !== node), node]},
  }
}

function release(vote: Vote, node: string, path: string): Vote {
  const {[node]: _released, ...pairs} = vote.pairs
  return {pairs, holders: {...vote.holders, [path]: (vote.holders[path] ?? []).filter((each) => each !== node)}}
}

function winning(world: World, vote: Vote, entry: Entry, scored: readonly Scored[], pick: Pick) {
  const ordered = orderedTwin(world, vote, entry, scored, pick)
  const tie = ordered === null ? world.rules.figmaPair.tieScore : 0
  const settled = pick.score >= world.rules.figmaPair.threshold && !tiedApart(world, pick, scored, tie)
  return settled ? {pick, ordered} : null
}

function heldText(world: World, vote: Vote, entry: Entry): Pick | null {
  if (entry.node.kind.type !== 'text' || entry.parent === null) return null
  const held = vote.pairs[entry.parent.id]
  const element = held === undefined ? undefined : world.byPath[held.path]
  const text = element === undefined ? '' : TextMachine.normalize(element.text)
  if (held === undefined || text === '' || text !== TextMachine.normalize(entry.node.kind.text)) return null
  const nested = world.elements.some((other) => other.chain.includes(held.path) && other.text.trim() !== '')
  return nested ? null : held
}

function textsUnder(node: DesignNode): string[] {
  return walkTree(node)
    .flatMap((visit) => (visit.node.kind.type === 'text' ? [TextMachine.normalize(visit.node.kind.text)] : []))
    .filter(Boolean)
}

function displaced(world: World, state: Walk, entry: Entry, offered: readonly Scored[]): Walk | null {
  const lines = textsUnder(entry.node)
  const first = lines[0]
  const carriers = world.elements.flatMap((element): Element[] => {
    const text = TextMachine.normalize(element.text)
    if (taken(state, element.path) || BoxMachine.area(element.box) === 0) return []
    if (first === undefined)
      return pictured(entry.node) && element.img && !claimed(world, state, entry, element) ? [element] : []
    if (entry.node.kind.type === 'text' || !text.includes(first)) return text === first ? [element] : []
    const holder = [element.path, ...element.chain].find((path) => holdsAll(world, path, lines)) ?? ''
    const holding = world.byPath[holder]
    return holding === undefined || taken(state, holding.path) ? [] : [holding]
  })
  const scored = uniqBy(carriers, (element) => element.path)
    .filter((element) => !offered.some((rival) => rival.path === element.path))
    .flatMap((element) => score(world, state, entry, element, true))
  const pick = pickBest(scored, world.rules)
  if (pick === null) return null
  return {
    ...state,
    ...pair(state, entry.node.id, pick),
    ballots: [...state.ballots, ...ballots(world, entry.node.id, scored, pick.path)],
  }
}

function claimed(world: World, vote: Vote, entry: Entry, element: Element): boolean {
  return world.entries.some(
    (other) =>
      other.node !== entry.node &&
      pictured(other.node) &&
      vote.pairs[other.node.id] === undefined &&
      score(world, vote, other, element, false).length > 0,
  )
}

function sameBoxParent(vote: Vote, entry: Entry, rules: Tolerances): Pick | undefined {
  if (entry.parent === null || !sameBox(entry.box, designBox(entry.parent), rules.geometryPx)) return undefined
  return vote.pairs[entry.parent.id]
}

function ballots(world: World, node: string, scored: readonly Scored[], won: string | null): Ballot[] {
  return scored.map((entry) => ({
    node,
    candidate: world.byPath[entry.path]?.id ?? '',
    path: entry.path,
    ...entry.layers,
    total: entry.score,
    won: entry.path === won,
  }))
}

function sharesParent(world: World, vote: Vote, entry: Entry, path: string): boolean {
  if (
    entry.node.kind.type === 'text' ||
    entry.parent === null ||
    !sameBox(entry.box, designBox(entry.parent), world.rules.geometryPx)
  )
    return false
  const held = vote.pairs[entry.parent.id]?.path
  const parent = held === undefined ? undefined : world.byPath[held]
  const own = world.byPath[path]
  if (parent === undefined || own === undefined) return false
  return BoxMachine.iou(entry.box, parent.box) > BoxMachine.iou(entry.box, own.box)
}

function holds(world: World, vote: Vote, entry: Entry, pin: Pin): boolean {
  const parentPath = entry.parent === null ? null : (vote.pairs[entry.parent.id]?.path ?? null)
  if (parentPath === pin.path) return true
  const element = world.byPath[pin.path]
  const own = element === undefined ? undefined : score(world, vote, entry, element, false)[0]
  if (own === undefined) return false
  const best = pickBest(rivals(world, vote, entry), world.rules)
  return best === null || best.score <= own.score + pin.margin
}

function rivals(world: World, vote: Vote, entry: Entry): Scored[] {
  return world.elements.flatMap((element) =>
    taken(vote, element.path) || element.box.w === 0 || element.box.h === 0
      ? []
      : score(world, vote, entry, element, false),
  )
}

export function readElements(root: IdNode): Element[] {
  const doms = walkIds(root).flatMap((site) => site.dom.map((dom, index) => ({dom, site, cssom: site.cssom[index]})))
  const tags: Readonly<Record<string, string>> = Object.fromEntries(
    doms.map(({dom, site}) => [dom.path, site.src.element]),
  )
  const plain = doms.flatMap(({dom, site, cssom}): Element[] => {
    const tag = site.src.element
    const chain = ancestorPaths(dom.path).filter((path) => tags[path] !== undefined)
    if (SKIPPED_TAGS.includes(tag) || chain.some((path) => tags[path] === 'svg')) return []
    return [
      {
        id: site.id,
        path: dom.path,
        box: dom.box,
        text: dom.text,
        kids: dom.kids,
        img: IMAGE_TAGS.includes(tag) || dom.drawn,
        tag,
        classes: site.src.classes,
        cssom,
        sole: undefined,
        wrapper: undefined,
        chain,
      },
    ]
  })
  const children = groupBy(plain, (element) => element.chain[0] ?? '')
  const parents = keyBy(plain, (element) => element.path)
  return plain.map((element) => {
    const [only, ...rest] = children[element.path] ?? []
    const parent = parents[element.chain[0] ?? '']
    const alone = (children[element.chain[0] ?? ''] ?? []).length === 1
    const own = {box: element.box, cssom: element.cssom}
    return {
      ...element,
      sole: rest.length === 0 && only !== undefined ? {box: only.box, cssom: only.cssom} : undefined,
      wrapper: alone && parent !== undefined ? {box: parent.box, sole: own} : undefined,
    }
  })
}

function ancestorPaths(path: string): string[] {
  const steps = path.split('/')
  return steps
    .slice(1, -1)
    .map((_unused, index) => steps.slice(0, index + 2).join('/'))
    .toReversed()
}

function shift(world: World, vote: Vote, node: DesignNode | null): {x: number; y: number} {
  if (node === null) return {x: 0, y: 0}
  if (node.implied === true) return shift(world, vote, world.parents[node.id] ?? null)
  const path = vote.pairs[node.id]?.path
  const element = path === undefined ? undefined : world.byPath[path]
  if (element === undefined) return {x: 0, y: 0}
  const design = designBox(node)
  return {x: design.x - element.box.x, y: design.y - element.box.y}
}

function anchor(world: World, vote: Vote, node: DesignNode, from: DesignNode): Anchor | null {
  const parent = world.parents[node.id] ?? null
  if (parent === null) return null
  const path = vote.pairs[parent.id]?.path
  const contains = holdsChildren({...parent, children: [from]}, designBox(parent))
  if (path === undefined || !contains || parent.implied === true) return anchor(world, vote, parent, from)
  return {node: parent, path}
}

function underAnchor(world: World, vote: Vote, element: Element, held: Anchor): boolean {
  if (world.parents[held.node.id] === null || directlyUnder(world, vote, element, held)) return true
  const above = twinAbove(world, vote, held)
  return above !== null && underAnchor(world, vote, element, above)
}

function twinAbove(world: World, vote: Vote, held: Anchor): Anchor | null {
  const parent = world.parents[held.node.id] ?? null
  const path = parent === null ? undefined : vote.pairs[parent.id]?.path
  if (
    parent === null ||
    path === undefined ||
    !sameBox(designBox(parent), designBox(held.node), world.rules.geometryPx)
  )
    return null
  return {node: parent, path}
}

function directlyUnder(world: World, vote: Vote, element: Element, held: Anchor): boolean {
  const real = (path: string) => (vote.holders[path] ?? []).filter((node) => !world.implied.includes(node))
  const holder = element.chain.find((path) => real(path).length > 0)
  if (holder === held.path) return true
  if (holder === undefined || !element.chain.includes(held.path)) return false
  return real(holder).some((node) => within(world, node, held.node.id))
}

function within(world: World, node: string, above: string): boolean {
  const parent = world.parents[node] ?? null
  if (parent === null) return false
  return parent.id === above || within(world, parent.id, above)
}

function score(world: World, vote: Vote, entry: Entry, element: Element, anywhere: boolean): Scored[] {
  const {rules} = world
  const weights = rules.figmaPair
  const {node, box} = entry
  const placed = BoxMachine.moved(element.box, shift(world, vote, entry.parent))
  const flowed = {...placed, y: placed.y - grownAbove(world, vote, entry)}
  if (!anywhere && BoxMachine.outsideWindow(box, flowed, weights)) return []
  if (node.implied === true && !holdsChildren(node, placed)) return []
  if (element.kids === 0 && holdsText(node)) return []
  if (thickerThanLine(node, box, element.box, rules.geometryPx)) return []
  if (blankFrame(node) && pastBothEnds(box, flowed, weights.blankFramePastPx)) return []
  const held = anchor(world, vote, node, node)
  if (held !== null && !underAnchor(world, vote, element, held)) return []
  const image = pictured(node) && element.img ? weights.imageBonus : 0
  const parent = held === null ? 0 : weights.parentBonus
  const loose = BoxMachine.iou(
    BoxMachine.expand(box, weights.looseGrowPx),
    BoxMachine.expand(flowed, weights.looseGrowPx),
  )
  const dom = weights.overlapWeight * loose + textual(node, element, rules) + image + parent
  const src = kindFit(node, element, rules) + weights.nameWeight * namedAs(node, element)
  const cssom = layoutVote(node, element, rules)
  return [{path: element.path, score: dom + src + cssom, layers: {dom, src, cssom}}]
}

function thickerThanLine(node: DesignNode, box: Box, element: Box, px: number): boolean {
  if (node.figma?.type !== 'LINE') return false
  const across = box.w > box.h ? element.h - box.h : element.w - box.w
  return across > px
}

function blankFrame(node: DesignNode): boolean {
  const {fills, strokes, effects} = node.figma?.fields ?? {}
  const listed = (value: readonly unknown[] | undefined) => value !== undefined && value.length > 0
  return node.kind.type === 'box' && node.children.length > 0 && ![fills, strokes, effects].some(listed)
}

function pastBothEnds(box: Box, element: Box, px: number): boolean {
  const past = (start: number, size: number, outer: number, outerSize: number) =>
    outer < start - px && outer + outerSize > start + size + px
  return past(box.x, box.w, element.x, element.w) || past(box.y, box.h, element.y, element.h)
}

function textual(node: DesignNode, element: Element, rules: Tolerances): number {
  const weights = rules.figmaPair
  if (node.kind.type === 'text') {
    const shown = TextMachine.normalize(element.text)
    const similarity = TextMachine.dice(TextMachine.normalize(node.kind.text), shown)
    return weights.textWeight * similarity - (shown === '' ? weights.textlessPenalty : 0)
  }
  return LEAF_SHAPES.includes(node.figma?.type ?? '') && element.kids === 0 ? weights.leafShapeBonus : 0
}

function grownAbove(world: World, vote: Vote, entry: Entry): number {
  return (entry.parent?.children ?? []).reduce((total, sibling) => {
    const design = designBox(sibling)
    const path = vote.pairs[sibling.id]?.path
    const element = path === undefined ? undefined : world.byPath[path]
    const above = sibling !== entry.node && BoxMachine.bottom(design) <= entry.box.y + world.rules.geometryPx
    if (element === undefined || !above || sibling.figma?.absolute === true) return total
    return total + element.box.h - design.h
  }, 0)
}

function holdsText(node: DesignNode): boolean {
  const drawn = node.children.filter((child) => child.implied !== true)
  return drawn.length > 1 && drawn.some((child) => child.kind.type === 'text')
}

function kindFit(node: DesignNode, element: Element, rules: Tolerances): number {
  const fit = (yes: boolean) => (yes ? rules.figmaPair.elementKindWeight : -rules.figmaPair.elementKindWeight)
  if (node.kind.type === 'text') return fit(element.text !== '')
  if (pictured(node)) return fit(element.img || (element.kids === 0 && element.text === ''))
  if (node.children.some((child) => child.implied !== true)) return fit(element.kids > 0 || element.text !== '')
  return 0
}

export function pictured(node: DesignNode): boolean {
  return node.kind.type === 'image' || (node.figma?.fields.image === true && node.children.length === 0)
}

function namedAs(node: DesignNode, element: Element): number {
  const name = TextMachine.normalize(node.figma?.name ?? '')
  const typed = TextMachine.normalize(node.figma?.type ?? '')
  if (node.kind.type === 'text' || name.split(' ')[0] === typed) return 0
  const tokens = [element.tag, ...element.classes.flatMap((hint) => [hint, ...TextMachine.normalize(hint).split(' ')])]
  return Math.max(0, ...tokens.map((token) => TextMachine.dice(name, TextMachine.normalize(token))))
}

function readingOrder(a: Box, b: Box): number {
  const shared = BoxMachine.sharedSpan(a, b, 'y')
  return shared >= Math.min(a.h, b.h) / 2 ? a.x - b.x : a.y - b.y
}

function orderedTwin(world: World, vote: Vote, entry: Entry, scored: readonly Scored[], pick: Pick): string | null {
  const margin = world.rules.pairMargin
  const threshold = world.rules.figmaPair.threshold
  if (entry.parent === null || pick.margin > margin) return null
  const topPair = scored
    .filter((each) => each.score >= threshold && pick.score - each.score <= margin)
    .toSorted((a, b) => b.score - a.score)
    .slice(0, 2)
    .toSorted((a, b) => a.path.localeCompare(b.path, 'en', {numeric: true}))
  const placed = entry.parent.children.toSorted((a, b) => readingOrder(designBox(a), designBox(b)))
  const type = entry.node.figma?.type
  const twins = placed.filter(
    (sibling) =>
      sibling === entry.node || twinned(world, vote, {...entry, node: sibling, box: designBox(sibling)}, topPair, type),
  )
  if (topPair.length < 2 || twins.length !== 2) return null
  return topPair[twins.indexOf(entry.node)]?.path ?? null
}

function twinned(
  world: World,
  vote: Vote,
  entry: Entry,
  topPair: readonly Scored[],
  type: string | undefined,
): boolean {
  if (entry.node.kind.type === 'text' || entry.node.figma?.type !== type) return false
  const best = pickBest(
    world.elements.flatMap((element) => score(world, vote, entry, element, false)),
    world.rules,
  )
  return (
    best !== null && best.score >= world.rules.figmaPair.threshold && topPair.some((each) => each.path === best.path)
  )
}

export function solidFill(node: DesignNode): string | null {
  const fills = node.figma?.fields.fills ?? []
  const fill = fills[0]
  if (fills.length !== 1 || fill?.type !== 'solid' || fill.color === undefined) return null
  return fill.color.toLowerCase()
}

function paints(element: Element | undefined, node: DesignNode): boolean {
  const fill = solidFill(node)
  const background = element?.cssom?.background.toLowerCase() ?? ''
  return fill !== null && background.length === 7 && background === fill
}

function paintedTwin(world: World, pick: Pick, scored: readonly Scored[], node: DesignNode): string {
  if (pick.margin > 0 || solidFill(node) === null) return pick.path
  const match = scored.filter((each) => each.score === pick.score).find((each) => paints(world.byPath[each.path], node))
  return match?.path ?? pick.path
}

function outermostTwin(world: World, pick: Pick, scored: readonly Scored[], node: DesignNode): string {
  const winner = world.byPath[pick.path]
  if (winner === undefined || node.kind.type === 'text' || paints(winner, node)) return pick.path
  const outer = scored
    .flatMap((each) => {
      const other = world.byPath[each.path]
      return each.score >= world.rules.figmaPair.threshold &&
        other !== undefined &&
        winner.chain.includes(other.path) &&
        sameBox(other.box, winner.box, world.rules.geometryPx)
        ? [other]
        : []
    })
    .toSorted((a, b) => a.chain.length - b.chain.length)
  return outer[0]?.path ?? pick.path
}

function holdingTwin(world: World, entry: Entry, pick: Pick, scored: readonly Scored[], path: string): string {
  const said = textsUnder(entry.node)
  const margin = world.rules.pairMargin
  if (pick.margin > margin || said.length === 0 || holdsAll(world, path, said)) return path
  const winner = world.byPath[path]
  const holders = scored
    .filter(
      (rival) =>
        pick.score - rival.score <= margin &&
        winner?.chain.includes(rival.path) === true &&
        holdsAll(world, rival.path, said),
    )
    .toSorted((a, b) => (world.byPath[b.path]?.chain.length ?? 0) - (world.byPath[a.path]?.chain.length ?? 0))
  return holders[0]?.path ?? path
}

function glyphHolder(world: World, vote: Vote, node: DesignNode, path: string): string {
  const said = TextMachine.normalize(world.byPath[path]?.text ?? '')
  if (node.kind.type !== 'text' || said === '') return path
  const inner = world.elements
    .filter(
      (element) =>
        element.chain.includes(path) &&
        !taken(vote, element.path) &&
        BoxMachine.area(element.box) > 0 &&
        TextMachine.normalize(element.text) === said,
    )
    .toSorted((left, right) => right.chain.length - left.chain.length)[0]
  return inner?.path ?? path
}

function holdsAll(world: World, path: string, said: readonly string[]): boolean {
  const held = world.elements.filter((element) => element.path === path || element.chain.includes(path))
  const text = TextMachine.normalize(held.map((element) => element.text).join(' '))
  return said.every((line) => text.includes(line))
}

function tiedApart(world: World, pick: Pick, scored: readonly Scored[], tie: number): boolean {
  const winner = world.byPath[pick.path]
  if (pick.margin > tie || winner === undefined) return false
  return scored.some((each) => {
    const other = world.byPath[each.path]
    const gap = pick.score - each.score
    if (gap > tie || each.path === pick.path || other === undefined) return false
    const nested = other.chain.includes(winner.path) || winner.chain.includes(other.path)
    return !nested || (gap <= 0 && !sameBox(other.box, winner.box, world.rules.geometryPx))
  })
}

function holdsChildren(node: DesignNode, box: Box): boolean {
  return node.children.every((child) => BoxMachine.containsPoint(box, BoxMachine.center(designBox(child))))
}

function pickBest(scored: readonly Candidate[], rules: Tolerances): Pick | null {
  const found = scored.reduce<{best: Candidate | null; second: number}>(
    (state, entry) => {
      if (entry.score > (state.best?.score ?? 0)) return {best: entry, second: state.best?.score ?? 0}
      return entry.score > state.second ? {best: state.best, second: entry.score} : state
    },
    {best: null, second: 0},
  )
  if (found.best === null) return null
  const candidates = scored
    .toSorted((a, b) => b.score - a.score)
    .slice(0, rules.figmaPair.candidatesKept)
    .map((each) => ({path: each.path, score: each.score}))
  return {path: found.best.path, score: found.best.score, margin: found.best.score - found.second, candidates}
}

export function designBox(node: DesignNode): Box {
  const box = node.figma?.box ?? node.box
  if (node.figma?.type !== 'LINE') return box
  const weight = node.figma.fields.strokeWeight ?? 1
  const flat = box.h < weight
  const upright = box.w < weight
  return {
    x: upright ? box.x + box.w / 2 - weight / 2 : box.x,
    y: flat ? box.y + box.h / 2 - weight / 2 : box.y,
    w: upright ? weight : box.w,
    h: flat ? weight : box.h,
  }
}

function sameBox(a: Box, b: Box, px: number): boolean {
  return (
    Math.abs(a.x - b.x) <= px && Math.abs(a.y - b.y) <= px && Math.abs(a.w - b.w) <= px && Math.abs(a.h - b.h) <= px
  )
}

function layoutVote(node: DesignNode, element: Element, rules: Tolerances): number {
  const weight = rules.figmaPair.layoutRoleWeight
  const {cssom} = element
  if (cssom === undefined) return 0
  const mode = node.figma?.mode ?? null
  if (mode === 'HORIZONTAL' || mode === 'VERTICAL') return flowVote(node, element, cssom, mode === 'HORIZONTAL', rules)
  if (node.kind.type !== 'text') return 0
  return laidOut(cssom) && element.kids > 0 ? -weight : weight
}

function flowVote(node: DesignNode, element: Element, cssom: Cssom, horizontal: boolean, rules: Tolerances): number {
  const weight = rules.figmaPair.layoutRoleWeight
  if (element.wrapper !== undefined && paddedFlow(node, element.wrapper, rules) !== null) return 0
  if (node.children.length < 2 || node.children.some((child) => child.implied === true)) return 0
  const row = flowRow(cssom) ?? (laidOut(cssom) ? null : paddedFlow(node, element, rules))
  if (row === null) return 0
  return row === horizontal ? weight : -weight
}

function laidOut(cssom: Cssom): boolean {
  return cssom.display.includes('flex') || cssom.display.includes('grid')
}

function flowRow(cssom: Cssom): boolean | null {
  const flex = cssom.display.includes('flex')
  if (!flex && (cssom.columns ?? 0) < 2) return null
  return flex ? cssom.flexDirection.startsWith('row') : true
}

function paddedFlow(
  node: DesignNode,
  element: {readonly box: Box; readonly sole: Sole | undefined},
  rules: Tolerances,
) {
  const {sole, box} = element
  const pad = node.figma?.fields.layout?.pad
  if (sole === undefined || sole.cssom === undefined || pad === undefined) return null
  const inner = sole.box
  const inset = [
    inner.y - box.y,
    BoxMachine.right(box) - BoxMachine.right(inner),
    BoxMachine.bottom(box) - BoxMachine.bottom(inner),
    inner.x - box.x,
  ]
  const px = rules.geometryPx
  const atPad = inset.map((side, index) => Math.abs(side - (pad[index] ?? 0)) <= px)
  const fits =
    inset.some((side, index) => side > px && atPad[index] === true) &&
    inset.every((side, index) => atPad[index] === true || Math.abs(side) <= px)
  return fits ? flowRow(sole.cssom) : null
}
