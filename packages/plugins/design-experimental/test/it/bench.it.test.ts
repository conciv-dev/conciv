import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {corpusBench} from '../utils/bench/bench.js'
import {applyEdit} from '../utils/bench/edits.js'
import {nearestCandidates} from '../../src/pairing/candidates.js'
import {measuredScorer} from '../../src/pairing/scorer.js'
import {readPlaced} from '../../src/pairing/sides.js'
import {assignmentSolver} from '../../src/pairing/solver.js'
import {bandStabiliser} from '../../src/pairing/stabiliser.js'
import type {Edit} from '../utils/bench/service.js'
import {loadCorpusPage} from '../utils/corpus/corpus.js'
import {testMatchers} from '../utils/matchers.js'

describe('the bench', () => {
  it('counts every outcome apart, repeats itself, and flips only where a rename or a wrap moved a pair', async () => {
    const oneWrapper = 1
    const nothingMoved = 0
    const page = await loadCorpusPage({page: 'chal1-figma', design: 'figma-tagged-nodes'})
    const pairing = {
      matchers: testMatchers(),
      candidates: nearestCandidates,
      scorer: measuredScorer,
      solver: assignmentSolver,
      covers: [],
      stabiliser: bandStabiliser,
    }
    const linked = new Set(page.gold.map((link) => link.left.key))
    const sided = readPlaced(page.left).filter((one) => linked.has(one.ref.key))
    const named = sided
      .filter((one) => one.placement.family === 'text')
      .toSorted((one, other) => other.placement.name.length - one.placement.name.length)
      .at(0)
    const deepest = sided
      .filter((one) => one.ref.key !== page.left.root.key)
      .toSorted((one, other) => other.extent - one.extent)
      .at(0)
    const rename: Edit = {
      does: 'rename',
      side: 'left',
      target: named?.ref ?? {model: 'fom', key: 'none'},
      to: 'Renamed Node',
    }
    const wrap: Edit = {does: 'wrap', side: 'left', target: deepest?.ref ?? {model: 'fom', key: 'none'}}
    const edits: readonly Edit[] = [rename, wrap]
    const corpus = {fit: [], held: [page]}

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
    const wrapped = applyEdit(page, wrap)
    expect(Object.keys(wrapped?.left.byKey ?? {}).length).toBe(Object.keys(page.left.byKey).length + oneWrapper)
    const unedited = await Effect.runPromise(corpusBench.run({corpus, pairing, edits: []}))
    expect(unedited.flips).toBe(nothingMoved)
    expect(report.flips).toBeLessThan(scored?.placed.matched ?? 0)

    const fillsTheGoldLinksAlreadyCarry = 20
    const filled = scored?.filled
    expect(report.filled).toEqual(filled)
    expect(filled?.readings.length).toBeGreaterThan(fillsTheGoldLinksAlreadyCarry)
    expect(filled?.readings.every((reading) => Number.isFinite(reading.deltaE2000))).toBe(true)
    expect(filled?.readings.some((reading) => reading.surface === 'flat')).toBe(true)
    expect(filled?.readings.some((reading) => reading.surface === 'text-or-edge')).toBe(true)
    expect(filled?.pageUnstated).toBeGreaterThan(nothingMoved)

    const contest = await Effect.runPromise(corpusBench.compare({base: report, challenger: again}))
    expect(contest).toEqual({
      pages: [{page: 'chal1-figma', base: scored?.placed, challenger: scored?.placed}],
      won: 0,
      lost: 0,
      tied: 1,
    })
  })
})
