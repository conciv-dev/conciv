import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {corpusBench} from '../../src/bench/bench.js'
import {nearestCandidates} from '../../src/pairing/candidates.js'
import {measuredScorer} from '../../src/pairing/scorer.js'
import {readSide} from '../../src/pairing/sides.js'
import {assignmentSolver} from '../../src/pairing/solver.js'
import {bandStabiliser} from '../../src/pairing/stabiliser.js'
import type {Edit} from '../../src/services/bench.js'
import {loadCorpusPage} from '../utils/corpus.js'

describe('the bench', () => {
  it('counts every outcome apart, repeats itself, and flips only where a rename or a wrap moved a pair', async () => {
    const page = await loadCorpusPage({page: 'chal1-figma', design: 'figma-tagged-nodes'})
    const pairing = {
      candidates: nearestCandidates,
      scorer: measuredScorer,
      solver: assignmentSolver,
      stabiliser: bandStabiliser,
    }
    const linked = new Set(page.gold.map((link) => link.left.key))
    const sided = readSide(page.left).filter((one) => linked.has(one.ref.key))
    const named = sided
      .filter((one) => one.placement.family === 'text')
      .toSorted((one, other) => other.placement.name.length - one.placement.name.length)
      .at(0)
    const deepest = sided
      .filter((one) => one.ref.key !== page.left.root.hash)
      .toSorted((one, other) => other.extent - one.extent)
      .at(0)
    const edits: readonly Edit[] = [
      {does: 'rename', side: 'left', target: named?.ref ?? {model: 'fom', key: 'none'}, to: 'Renamed Node'},
      {does: 'wrap', side: 'left', target: deepest?.ref ?? {model: 'fom', key: 'none'}},
    ]
    const corpus = {fit: [], judge: [page]}

    const report = await Effect.runPromise(corpusBench.run({corpus, pairing, edits}))
    const again = await Effect.runPromise(corpusBench.run({corpus, pairing, edits}))
    const [scored] = report.perPage

    expect(report.fitted).toEqual([])
    expect(scored?.page).toBe('chal1-figma')
    expect(report).toEqual(again)
    expect(report.placed).toEqual(scored?.placed)
    expect(scored?.placed.matched).toBeGreaterThan(page.gold.length * 0.9)
    expect(scored?.placed.spurious).toBeGreaterThan(0)
    expect((scored?.placed.matched ?? 0) + (scored?.placed.missed ?? 0) + (scored?.placed.error ?? 0)).toBe(
      page.gold.length,
    )
    expect(report.flips).toBeGreaterThan(0)

    const contest = await Effect.runPromise(corpusBench.compare({base: report, challenger: again}))
    expect(contest).toEqual({
      pages: [{page: 'chal1-figma', base: scored?.placed, challenger: scored?.placed}],
      won: 0,
      lost: 0,
      tied: 1,
    })
  })
})
