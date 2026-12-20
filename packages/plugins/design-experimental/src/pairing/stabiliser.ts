import {Effect} from 'effect'
import type {Edge} from '../model/edge.js'
import type {Band, Mapping, Standing, StandingEntry} from '../model/mapping.js'
import {reviveMapping} from '../model/mapping.js'
import type {Ref} from '../model/ref.js'
import type {Stabiliser} from '../services/stabiliser.js'

const FIRST_RUN = 1

const address = (ref: Ref) => `${ref.model}:${ref.key}`

const sortKey = (edge: Edge) => `${address(edge.left)}|${address(edge.right)}`

const standsOn = (standing: Standing): Edge | null => {
  if (standing.state === 'matched' || standing.state === 'tentative') return standing.edge
  return standing.state === 'lost' ? standing.was : null
}

const readRuns = (standing: Standing | null): number =>
  standing === null || standing.state === 'lost' || standing.state === 'orphan' ? 0 : standing.runs

const keepsIts = (input: {
  readonly fresh: Edge
  readonly previous: Mapping | null
  readonly band: Band
  readonly claimed: ReadonlySet<string>
}): Edge => {
  const was = input.previous?.at(input.fresh.left)
  const incumbent = was === undefined || was === null ? null : standsOn(was)
  if (incumbent === null || address(incumbent.right) === address(input.fresh.right)) return input.fresh
  if (input.claimed.has(address(incumbent.right))) return input.fresh
  return input.fresh.margin >= input.band.incumbent ? input.fresh : incumbent
}

export const bandStabiliser: Stabiliser = (input) =>
  Effect.sync((): Mapping => {
    const ordered = input.fresh.toSorted((first, second) => (sortKey(first) < sortKey(second) ? -1 : 1))
    const claimed = new Set(ordered.map((edge) => address(edge.right)))
    const edges = ordered.map((fresh) => keepsIts({fresh, previous: input.previous, band: input.band, claimed}))
    const standings: StandingEntry[] = edges.map((edge) => {
      const was = input.previous?.at(edge.left) ?? null
      const incumbent = was === null ? null : standsOn(was)
      const kept = incumbent !== null && address(incumbent.right) === address(edge.right)
      const runs = (kept ? readRuns(was) : 0) + FIRST_RUN
      const settled = edge.margin >= input.band.margin && runs >= input.band.mint
      return {node: edge.left, standing: settled ? {state: 'matched', edge, runs} : {state: 'tentative', edge, runs}}
    })
    const held = new Set(edges.map((edge) => address(edge.left)))
    const lost: StandingEntry[] = (input.previous?.standings ?? []).flatMap((entry) => {
      if (held.has(address(entry.node))) return []
      const was = standsOn(entry.standing)
      const missing = (entry.standing.state === 'lost' ? entry.standing.missing : 0) + FIRST_RUN
      if (was === null || missing > input.band.retire) return []
      return [{node: entry.node, standing: {state: 'lost', was, missing}}]
    })
    const stood = new Set([...held, ...lost.map((entry) => address(entry.node))])
    const orphans: StandingEntry[] = input.refused.flatMap((refusal) =>
      stood.has(address(refusal.node))
        ? []
        : [{node: refusal.node, standing: {state: 'orphan', tried: [...refusal.tried]}}],
    )
    return reviveMapping({
      edges,
      standings: [...standings, ...lost, ...orphans],
      revision: (input.previous?.revision ?? 0) + FIRST_RUN,
      fingerprints: null,
    })
  })
