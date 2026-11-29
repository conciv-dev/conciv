export * as PairMachine from './pair-machine.js'
import {keyBy, uniqBy} from 'es-toolkit'
import type {Box, DesignNode} from '../model/design.js'
import {walkTree} from '../model/tree-machine.js'
import {BoxMachine} from '../geometry/box-machine.js'
import {TextMachine} from '../geometry/text-machine.js'
import type {Tolerances} from '../tolerances.js'
import type {IdNode} from './id-tree-machine.js'
import {
  blankFrame,
  designBox,
  holdsChildren,
  holdsText,
  kindFit,
  layoutVote,
  namedAs,
  paints,
  pastBothEnds,
  pictured,
  readElements,
  readingOrder,
  sameEdges,
  solidFill,
  textual,
  thickerThanLine,
  type Element,
} from './pair-terms-machine.js'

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
  if (entry.parent === null || !sameEdges(entry.box, designBox(entry.parent), rules.geometryPx)) return undefined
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
    !sameEdges(entry.box, designBox(entry.parent), world.rules.geometryPx)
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
    !sameEdges(designBox(parent), designBox(held.node), world.rules.geometryPx)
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
        sameEdges(other.box, winner.box, world.rules.geometryPx)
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
    return !nested || (gap <= 0 && !sameEdges(other.box, winner.box, world.rules.geometryPx))
  })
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
