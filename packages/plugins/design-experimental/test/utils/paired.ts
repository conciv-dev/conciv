import type {Edge} from '../../src/model/edge.js'
import type {Differs} from '../../src/services/solver.js'

export const everyNodeApart: Differs = (one, other) => one.key !== other.key
import {edgeStanding, type Mapping, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'

export const pairedTo = (fom: string, dom: string): Edge => ({
  kind: 'fom-dom',
  left: {model: 'fom', key: fom},
  right: {model: 'dom', key: dom},
  relation: 'equivalent',
  reason: {by: 'vote', ballots: []},
  confidence: 0.9,
  margin: 0.5,
  moved: null,
})

export const standing = (edge: Edge): StandingEntry => ({
  at: edgeStanding(edge),
  standing: {state: 'matched', edge, runs: 2},
})

export const mappedTo = (edges: readonly Edge[]): Mapping =>
  reviveMapping({edges, standings: edges.map(standing), revision: 'r1', fingerprints: null})
