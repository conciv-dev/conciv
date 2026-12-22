import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {nearestCandidates} from '../../src/pairing/candidates.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {measuredScorer} from '../../src/pairing/scorer.js'
import {assignmentSolver} from '../../src/pairing/solver.js'
import {bandStabiliser} from '../../src/pairing/stabiliser.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'
import {loadCorpusPage} from '../utils/corpus/corpus.js'
import {testMatchers} from '../utils/matchers.js'

describe('the four pairing services', () => {
  it('turns one labelled page into a mapping that lands most of its gold links', async () => {
    const page = await loadCorpusPage({page: 'chal1-figma3', design: 'figma3-tagged-nodes'})
    const answer = await Effect.runPromise(
      runPairing({
        kind: page.kind,
        left: page.left,
        right: page.right,
        seeds: [],
        previous: null,
        explained: null,
        carried: null,
        pairing: {
          matchers: testMatchers(),
          candidates: nearestCandidates,
          scorer: measuredScorer,
          solver: assignmentSolver,
          covers: [],
          stabiliser: bandStabiliser,
        },
        deadline: {ms: 30_000},
        rules: MEASURED_TOLERANCES,
        dialect: NO_DIALECT,
        band: MEASURED_BAND,
        keep: CANDIDATES_KEPT,
        revision: 'r1',
      }),
    )

    const placed = new Set(answer.value.edges.map((edge) => `${edge.left.key}|${edge.right.key}`))
    const landed = page.gold.filter((link) => placed.has(`${link.left.key}|${link.right.key}`))

    expect(answer.complete).toBe(true)
    expect(answer.value.revision).toBe('r1')
    expect(landed.length).toBeGreaterThan(page.gold.length / 2)
    expect(answer.value.standings.map((entry) => entry.at.left.key)).toContain(page.gold[0]?.left.key ?? 'none')
  })
})
