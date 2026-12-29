import {Effect} from 'effect'
import type {Edge} from '../model/edge.js'
import type {Band, Mapping, Standing, StandingEntry} from '../model/mapping.js'
import {edgeStanding, reviveMapping, standsAt} from '../model/mapping.js'
import type {Ref} from '../model/ref.js'
import type {Inverts} from '../services/solver.js'
import type {Stabiliser} from '../services/stabiliser.js'

const FIRST_RUN = 1

const NO_RUNS = 0

const address = (ref: Ref) => `${ref.model}:${ref.key}`

const sortKey = (edge: Edge) => `${address(edge.left)}|${address(edge.right)}`

const outsideItsCover = (edge: Edge): Edge => {
  const {cover: _minted, ...carried} = edge
  return carried
}

const carriedOut = (standing: Standing): Edge | null => {
  if (standing.state === 'matched' || standing.state === 'tentative') return outsideItsCover(standing.edge)
  return standing.state === 'lost' ? outsideItsCover(standing.was) : null
}

const readRuns = (standing: Standing | null): number =>
  standing === null || standing.state === 'lost' || standing.state === 'orphan' ? NO_RUNS : standing.runs

const incumbents = (previous: Mapping | null): ReadonlyMap<string, Edge> => {
  const held = new Map<string, Edge>()
  for (const entry of previous?.standings ?? []) {
    const edge = carriedOut(entry.standing)
    if (edge === null || held.has(address(entry.at.left))) continue
    held.set(address(entry.at.left), edge)
  }
  return held
}

const keepsIts = (input: {
  readonly fresh: Edge
  readonly incumbent: Edge | null
  readonly band: Band
  readonly claimed: ReadonlySet<string>
  readonly inverts: Inverts
}): Edge => {
  if (input.incumbent === null || address(input.incumbent.right) === address(input.fresh.right)) return input.fresh
  if (input.claimed.has(address(input.incumbent.right))) return input.fresh
  if (input.inverts({left: input.fresh.left.key, right: input.incumbent.right.key}) !== null) return input.fresh
  return input.fresh.margin >= input.band.incumbent ? input.fresh : input.incumbent
}

export const bandStabiliser: Stabiliser = (input) =>
  Effect.sync((): Mapping => {
    const ordered = input.fresh.toSorted((first, second) => (sortKey(first) < sortKey(second) ? -1 : 1))
    const claimed = new Set(ordered.map((edge) => address(edge.right)))
    const held = incumbents(input.previous)
    const edges = ordered.map((fresh) =>
      keepsIts({
        fresh,
        incumbent: held.get(address(fresh.left)) ?? null,
        band: input.band,
        claimed,
        inverts: input.inverts,
      }),
    )
    const standings: StandingEntry[] = edges.map((edge) => {
      const was = input.previous?.at(edgeStanding(edge)) ?? null
      const runs = readRuns(was) + FIRST_RUN
      const settled = edge.margin >= input.band.margin && runs >= input.band.mint
      return {
        at: edgeStanding(edge),
        standing: settled ? {state: 'matched', edge, runs} : {state: 'tentative', edge, runs},
      }
    })
    const stood = new Set(standings.map((entry) => standsAt(entry.at)))
    const lost: StandingEntry[] = (input.previous?.standings ?? []).flatMap((entry) => {
      if (stood.has(standsAt(entry.at))) return []
      const was = carriedOut(entry.standing)
      const missing = (entry.standing.state === 'lost' ? entry.standing.missing : NO_RUNS) + FIRST_RUN
      if (was === null || missing > input.band.retire) return []
      const lastPairedRevision =
        entry.standing.state === 'lost' ? entry.standing.lastPairedRevision : input.previous?.revision
      return [{at: entry.at, standing: {state: 'lost', was, missing, lastPairedRevision}}]
    })
    const paired = new Set([...edges.map((edge) => address(edge.left)), ...lost.map((entry) => address(entry.at.left))])
    const orphans: StandingEntry[] = input.refused.flatMap((refusal) =>
      paired.has(address(refusal.node))
        ? []
        : [
            {
              at: {kind: input.kind, left: refusal.node, right: null},
              standing: {
                state: 'orphan',
                tried: [...refusal.tried],
                eccentricity: refusal.eccentricity,
                unseparated: refusal.unseparated,
                why: refusal.why,
                contestedBy: refusal.why === 'contested' ? refusal.contestedBy : undefined,
                prices: refusal.why === 'priced-out' ? refusal.prices : undefined,
              },
            },
          ],
    )
    return reviveMapping({
      edges,
      standings: [...standings, ...lost, ...orphans],
      revision: input.revision,
      fingerprints: null,
    })
  })
