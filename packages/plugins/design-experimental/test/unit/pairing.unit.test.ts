import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {ScoreSchema, type Score} from '../../src/model/edge.js'
import {BandSchema} from '../../src/model/mapping.js'
import type {Ref} from '../../src/model/ref.js'
import {SeedSchema} from '../../src/model/seed.js'
import {assignmentSolver} from '../../src/pairing/solver.js'
import {bandStabiliser} from '../../src/pairing/stabiliser.js'

describe('the pairing inputs', () => {
  it('weighs a seed in range, counts a band in whole runs, names its terms, and keeps what a refusal beat', async () => {
    const seed = {left: {model: 'fom', key: 'n1'}, right: {model: 'dom', key: 'e1'}, why: {by: 'stamp'}}
    expect(SeedSchema.safeParse({...seed, weight: 4}).success).toBe(true)
    expect(SeedSchema.safeParse({...seed, weight: 0}).success).toBe(false)
    expect(SeedSchema.safeParse({...seed, weight: -4}).success).toBe(false)
    expect(SeedSchema.safeParse({...seed, weight: Number.POSITIVE_INFINITY}).success).toBe(false)

    const band = {incumbent: 0.05, margin: 0.1, retire: 3}
    expect(BandSchema.safeParse({...band, mint: 2}).success).toBe(true)
    expect(BandSchema.safeParse({...band, mint: 1.5}).success).toBe(false)
    expect(BandSchema.safeParse({...band, mint: -1}).success).toBe(false)

    expect(ScoreSchema.safeParse({total: 2, terms: {overlap: 2}}).success).toBe(true)
    expect(ScoreSchema.safeParse({total: 2, terms: {'': 2}}).success).toBe(false)

    const LEFT: Ref = {model: 'fom', key: 'n1'}
    const RIGHT: Ref = {model: 'dom', key: 'e1'}
    const SCORE: Score = {total: 1, terms: {overlap: 1}}
    const REFUSED_PRICE = 10
    const solved = await Effect.runPromise(
      assignmentSolver({
        costs: {left: [LEFT], right: [RIGHT], of: () => [RIGHT], at: () => SCORE},
        cardinality: 'one',
        refuse: () => REFUSED_PRICE,
        deadline: {ms: 30_000},
      }),
    )

    expect(solved.complete).toBe(true)
    expect(solved.value.edges).toEqual([])
    expect(solved.value.refused).toEqual([{node: LEFT, tried: [{candidate: RIGHT, score: SCORE, won: false}]}])

    const mapping = await Effect.runPromise(
      bandStabiliser({
        fresh: solved.value.edges,
        refused: solved.value.refused,
        previous: null,
        band: {...band, mint: 2},
      }),
    )
    const standing = mapping.at(LEFT)

    expect(standing?.state).toBe('orphan')
    expect(standing !== null && standing.state === 'orphan' ? standing.tried : []).toEqual([
      {candidate: RIGHT, score: SCORE, won: false},
    ])
  })
})
