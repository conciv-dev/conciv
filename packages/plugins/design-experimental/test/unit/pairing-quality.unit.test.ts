import {describe, expect, it} from 'vitest'
import {readQuality} from '../../src/check/pairing-quality.js'
import type {Edge} from '../../src/model/edge.js'
import {edgeStanding, reviveMapping, type Mapping, type StandingEntry} from '../../src/model/mapping.js'

describe('a pairing says how good it is, not just how many it seated', () => {
  const seat = (node: number, evidence: {confidence: number; margin: number}): Edge => ({
    kind: 'fom-dom',
    left: {model: 'fom', key: `408:${String(node)}`},
    right: {model: 'dom', key: String(node)},
    relation: 'equivalent',
    reason: {by: 'vote', ballots: []},
    confidence: evidence.confidence,
    margin: evidence.margin,
    moved: null,
  })

  const took = (edge: Edge): StandingEntry => ({at: edgeStanding(edge), standing: {state: 'matched', edge, runs: 2}})

  const refused = (node: number): StandingEntry => ({
    at: {kind: 'fom-dom', left: {model: 'fom', key: `408:${String(node)}`}, right: null},
    standing: {state: 'orphan', tried: [], unseparated: null, why: 'unscored'},
  })

  const paired = (standings: readonly StandingEntry[]): Mapping =>
    reviveMapping({
      edges: standings.flatMap((entry) => (entry.standing.state === 'matched' ? [entry.standing.edge] : [])),
      standings,
      revision: 'r1',
      fingerprints: null,
    })

  const nodes = [1, 2, 3, 4]

  const certain = {confidence: 1, margin: 1}

  const atTheFloor = {confidence: 0.28, margin: 0.2}

  it('scores a right pairing above a refusing one, and a refusing one above a wrong one', () => {
    const right = readQuality(paired(nodes.map((node) => took(seat(node, certain)))))
    expect(right).toMatchObject({score: 1, distance: 0, nodes: 4, kept: 4, missed: 0, invented: 0})

    const refusing = readQuality(paired(nodes.map((node) => refused(node))))
    expect(refusing).toMatchObject({score: 0.5, nodes: 4, seated: 0, kept: 0, missed: 4, invented: 0})

    const wrong = readQuality(paired(nodes.map((node) => took(seat(node, atTheFloor)))))
    expect(wrong).toMatchObject({score: 0, nodes: 4, seated: 4, kept: 0, missed: 4, invented: 4})

    expect(right.score).toBeGreaterThan(refusing.score)
    expect(refusing.score).toBeGreaterThan(wrong.score)

    const half = readQuality(paired(nodes.slice(0, 2).map((node) => took(seat(node, certain)))))
    expect(half.score).toBe(1)

    const seatedWeakly = readQuality(
      paired([took(seat(1, certain)), took(seat(2, {confidence: 0.64, margin: 0.6})), refused(3), refused(4)]),
    )
    expect(seatedWeakly.score).toBeCloseTo(0.625, 3)
    expect(seatedWeakly.score).toBeLessThan(right.score)

    const barelyDecided = readQuality(paired(nodes.map((node) => took(seat(node, {confidence: 1, margin: 0.2})))))
    expect(barelyDecided).toMatchObject({score: 1, kept: 4, invented: 0, fit: 1})
    expect(barelyDecided.decided).toBeCloseTo(0, 10)

    const nothingToPair = readQuality(paired([]))
    expect(nothingToPair).toMatchObject({score: 1, distance: 0, nodes: 0, fit: null, decided: null})
  })
})
