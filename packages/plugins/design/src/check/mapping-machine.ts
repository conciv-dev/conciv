export * as MappingMachine from './mapping-machine.js'
import {groupBy, keyBy} from 'es-toolkit'
import type {DesignNode} from '../model/design.js'
import type {Coverage} from '../model/check.js'
import type {Live} from '../model/live.js'
import type {Tolerances} from '../tolerances.js'
import {
  readIds,
  selector,
  walkIds,
  walkLive,
  type Fom,
  type IdNode,
  type IdReads,
  type IdTree,
  type Mapping,
} from './id-tree-machine.js'
import {pairNodes, type Ballot, type Pin} from './pair-machine.js'

export type Mapped = {
  readonly mapping: Mapping
  readonly root: IdNode
  readonly reads: IdReads
  readonly dupes: readonly string[]
  readonly candidates: Coverage['candidates']
  readonly notRendered: readonly string[]
  readonly revoted: Coverage['revoted']
  readonly ballots: readonly Ballot[]
  readonly gone: readonly string[]
}

const REASONS = {
  dupe: 'its id and list key match more than one element',
  rival: 'its element moved under a new parent or a rival outscored it by more than its margin',
  evidence: 'the evidence under its id changed: box, element or classes',
  collapse: 'the page rendered under half the nodes of the last settled round, so every pin was voted again',
}

export function mapNodes(input: {
  readonly root: DesignNode
  readonly live: Live
  readonly built: IdTree
  readonly stored: Mapping
  readonly round: number
  readonly revote: boolean
  readonly rules: Tolerances
}): Mapped {
  const {built, stored, round, live} = input
  const sites = walkIds(built.root)
  const held = sites.flatMap((site) =>
    site.fom.map((entry) => ({
      site: site.id,
      entry,
      dom: site.dom.filter((dom) => entry.instance === null || dom.instance === entry.instance),
    })),
  )
  const pins: Pin[] = held.flatMap(({entry, dom}) => {
    const only = dom[0]
    return only === undefined || dom.length > 1 ? [] : [{node: entry.nodeId, path: only.path, margin: entry.margin}]
  })
  const paired = pairNodes({root: input.root, ids: built.root, pins, rules: input.rules})
  const elements = keyBy(walkLive(live), (element) => element.path)
  const pinned = Object.fromEntries(pins.map((pin) => [pin.node, pin.path]))
  const heldBy = keyBy(held, (item) => item.entry.nodeId)
  const voted = Object.entries(paired.pairs).flatMap(([nodeId, pick]) => {
    const element = elements[pick.path]
    if (element === undefined || element.key === null) return []
    const kept = pinned[nodeId] === element.path ? heldBy[nodeId]?.entry : undefined
    const fresh: Fom = {nodeId, instance: element.instance, confidence: pick.score, margin: pick.margin, round}
    return [{id: element.key, entry: kept ?? fresh, kept: kept !== undefined}]
  })
  const mapping: Mapping = Object.fromEntries(
    Object.entries(groupBy(voted, (vote) => vote.id)).map(([id, list]) => [
      id,
      {nodes: list.map((vote) => vote.entry)},
    ]),
  )
  const keptNodes = voted.flatMap((vote) => (vote.kept ? [vote.entry.nodeId] : []))
  const mappedNow = voted.map((vote) => vote.entry.nodeId)
  const present = sites.map((site) => site.id)
  const lost = [
    ...held.filter(({dom}) => dom.length === 0).map(({entry}) => entry.nodeId),
    ...Object.entries(stored).flatMap(([id, {nodes}]) =>
      present.includes(id) ? [] : nodes.map((entry) => entry.nodeId),
    ),
  ]
  const dupes = held.filter(({dom}) => dom.length > 1)
  const reasons = [
    ...dupes.map(({site}) => ({id: site, reason: REASONS.dupe})),
    ...pins.flatMap((pin) =>
      keptNodes.includes(pin.node) ? [] : [{id: heldBy[pin.node]?.site ?? '', reason: REASONS.rival}],
    ),
    ...Object.keys(stored)
      .filter((id) => built.changed.includes(id) && (stored[id]?.nodes.length ?? 0) > 0)
      .map((id) => ({id, reason: input.revote ? REASONS.collapse : REASONS.evidence})),
  ].filter((entry) => entry.id !== '')
  const revoted = Object.values(keyBy(reasons, (entry) => entry.id))
  const root = pinMapping(built.root, mapping)
  return {
    mapping,
    root,
    reads: readIds(root, live),
    dupes: dupes.map(({entry}) => entry.nodeId),
    candidates: Object.entries(paired.ties).flatMap(([node, tied]) => {
      const listed = tied.flatMap((candidate) => {
        const element = elements[candidate.path]
        if (element === undefined || element.key === null) return []
        return [{selector: selector(element.key, element.instance), score: candidate.score}]
      })
      return mappedNow.includes(node) || listed.length === 0 ? [] : [{node, candidates: listed}]
    }),
    notRendered: [...new Set(lost.filter((node) => !mappedNow.includes(node)))],
    revoted,
    ballots: paired.ballots,
    gone: Object.keys(stored).filter((id) => !present.includes(id)),
  }
}

export function pinMapping(node: IdNode, mapping: Mapping): IdNode {
  return {
    ...node,
    fom: mapping[node.id]?.nodes ?? [],
    children: node.children.map((child) => pinMapping(child, mapping)),
  }
}

export function readMapping(root: IdNode): Mapping {
  return Object.fromEntries(
    walkIds(root).flatMap((site) => (site.fom.length === 0 ? [] : [[site.id, {nodes: site.fom}]])),
  )
}
