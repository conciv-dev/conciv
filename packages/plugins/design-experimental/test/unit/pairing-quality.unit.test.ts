import {describe, expect, it} from 'vitest'
import type {Edge} from '../../src/model/edge.js'
import {readQuality} from '../../src/check/pairing-quality.js'
import {DOCUMENT_SOURCES, freshlyRead} from '../../src/model/tree.js'
import {edgeStanding, type Mapping, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'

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
    const rest = freshlyRead(DOCUMENT_SOURCES.rest)
    const matched = paired(nodes.map((node) => took(seat(node, certain))))
    const right = readQuality(matched, rest)
    expect(right.comparison).toContain(DOCUMENT_SOURCES.rest)
    expect(right.comparison).toContain('Do not compare these counts or the score across design sources')
    const agent = readQuality(matched, freshlyRead(DOCUMENT_SOURCES.agent))
    expect(agent.comparison).toContain(DOCUMENT_SOURCES.agent)
    expect(agent).toEqual({...right, comparison: agent.comparison})
    expect(right).toMatchObject({score: 1, distance: 0, nodes: 4, kept: 4, missed: 0, invented: 0})

    expect(
      right.measures,
      'the answer states beside the number what the number measures, because a caller who reads a score of 1 off coverage and confidence must not be able to read it as four right seats',
    ).toContain('it does not say whether a seat is on the element the design states')
    expect(right.measures).toContain('decided')
    expect(
      readQuality(
        paired(
          nodes.map((node) => took({...seat(node, certain), right: {model: 'dom', key: `elsewhere-${String(node)}`}})),
        ),
        rest,
      ),
      'the same four seats taken on four other elements answer the same quality, field for field, which is what measures says: every term is read off the ballots that chose the seats and none of them reads the element a seat was taken on',
    ).toEqual(right)

    const refusing = readQuality(paired(nodes.map((node) => refused(node))), rest)
    expect(refusing).toMatchObject({score: 0.5, nodes: 4, seated: 0, kept: 0, missed: 4, invented: 0})

    const wrong = readQuality(paired(nodes.map((node) => took(seat(node, atTheFloor)))), rest)
    expect(wrong).toMatchObject({score: 0, nodes: 4, seated: 4, kept: 0, missed: 4, invented: 4})

    expect(right.score).toBeGreaterThan(refusing.score)
    expect(refusing.score).toBeGreaterThan(wrong.score)

    const half = readQuality(paired(nodes.slice(0, 2).map((node) => took(seat(node, certain)))), rest)
    expect(half.score).toBe(1)

    const seatedWeakly = readQuality(
      paired([took(seat(1, certain)), took(seat(2, {confidence: 0.64, margin: 0.6})), refused(3), refused(4)]),
      rest,
    )
    expect(seatedWeakly.score).toBeCloseTo(0.625, 3)
    expect(seatedWeakly.score).toBeLessThan(right.score)

    const anchor = took({...seat(1, certain), relation: 'contains', cover: {id: 'fom:408:1', level: 0}})
    const members = [5, 6, 7].map((node) =>
      took({
        ...seat(node, atTheFloor),
        left: anchor.at.left,
        relation: 'contains',
        cover: {id: 'fom:408:1', level: 1},
      }),
    )
    const shared = took({...seat(2, certain), relation: 'part-of', cover: {id: 'dom:2', level: 0}})
    const joined = took({
      ...seat(3, certain),
      right: {model: 'dom', key: '2'},
      relation: 'part-of',
      cover: {id: 'dom:2', level: 1},
    })
    const covered = [anchor, shared, joined, refused(4)]
    const quality = readQuality(paired(covered), rest)
    expect(quality).toMatchObject({nodes: 4, seated: 3, missed: 1, score: 0.875})
    expect(readQuality(paired([...members, ...covered]), rest)).toEqual(quality)
    expect(readQuality(paired([...covered, ...members]), rest)).toEqual(quality)

    const barelyDecided = readQuality(paired(nodes.map((node) => took(seat(node, {confidence: 1, margin: 0.2})))), rest)
    expect(barelyDecided).toMatchObject({score: 1, kept: 4, invented: 0, fit: 1})
    expect(barelyDecided.decided).toBeCloseTo(0, 10)

    const nothingToPair = readQuality(paired([]), null)
    expect(nothingToPair.comparison).toContain(DOCUMENT_SOURCES.unknown)
    expect(nothingToPair).toMatchObject({score: 1, distance: 0, nodes: 0, fit: null, decided: null})
  })
})
