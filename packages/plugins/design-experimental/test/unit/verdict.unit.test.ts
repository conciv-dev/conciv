import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {checkScorerLayer} from '../../src/check/check-scorer.js'
import type {Hint} from '../../src/hints/hint.js'
import type {Delta} from '../../src/model/check.js'
import type {Edge} from '../../src/model/edge.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import {CheckScorer} from '../../src/services/check-scorer.js'
import {CheckOutputSchema, GetOutputSchema, type Verdict} from '../../src/tools/schemas.js'
import {readScored} from '../../src/tools/standings.js'

describe('every verdict the tools declare is one a run can reach', () => {
  const pair: Edge = {
    kind: 'fom-dom',
    left: {model: 'fom', key: '408:1243'},
    right: {model: 'dom', key: '18'},
    relation: 'equivalent',
    reason: {by: 'vote', ballots: []},
    confidence: 0.9,
    margin: 0.5,
    pinned: false,
    moved: null,
  }

  const matched: StandingEntry = {at: edgeStanding(pair), standing: {state: 'matched', edge: pair, runs: 1}}

  const orphaned: StandingEntry = {
    at: {kind: 'fom-dom', left: {model: 'fom', key: '408:1244'}, right: null},
    standing: {state: 'orphan', tried: [], unseparated: null},
  }

  const says: Hint = {
    kind: 'text',
    target: pair.right,
    design: pair.left,
    says: 'Save',
    renders: 'Submit',
    difference: 'different-words',
  }

  const violated: Delta = {
    pair,
    address: {names: 'node', node: pair.right},
    hint: says,
    stands: 'confident',
    honoured: 'violated',
    observed: 'Submit',
    commonRegion: pair.left,
    expectedByChance: 0.25,
  }

  const mapping = (standings: readonly StandingEntry[]) =>
    reviveMapping({edges: [pair], standings, revision: '9', fingerprints: null})

  const runs = {
    'not-yet': {mapping: mapping([matched]), complete: true, readings: 0, deltas: []},
    broken: {mapping: mapping([matched]), complete: true, readings: 1, deltas: [violated]},
    unsettled: {mapping: mapping([matched, orphaned]), complete: false, readings: 1, deltas: []},
    done: {mapping: mapping([matched]), complete: true, readings: 1, deltas: []},
  } satisfies Record<Verdict, Parameters<typeof readScored>[0]>

  it('reaches each of the four the check and get outputs declare, and declares no fifth', () => {
    const scorer = Effect.runSync(Effect.provide(CheckScorer, checkScorerLayer))
    const reached = Object.entries(runs).map(([asked, run]) => ({asked, verdict: scorer.verdict(readScored(run))}))

    expect(reached).toEqual([
      {asked: 'not-yet', verdict: 'not-yet'},
      {asked: 'broken', verdict: 'broken'},
      {asked: 'unsettled', verdict: 'unsettled'},
      {asked: 'done', verdict: 'done'},
    ])
    const produced = [...new Set(reached.map((one) => one.verdict))].toSorted()

    expect(CheckOutputSchema.shape.verdict.options.toSorted()).toEqual(produced)
    expect(GetOutputSchema.shape.regions.element.shape.verdict.options.toSorted()).toEqual(produced)
  })
})
