import {describe, expect, it} from 'vitest'
import {KEPT_TEXT} from '../../src/pairing/text.js'
import {loadCorpusPage} from '../utils/corpus/corpus.js'
import {measurePage, readOldRate, REFERENCE_RATE} from '../utils/corpus-bench.js'

describe('the matcher keeps its measured rate on a corpus page', () => {
  it('pairs the page it was tuned on at least as well as the scorer it replaced, and seats every candidate it generates inside its own family, which is why the one gold partner it drops is the one the two sides disagree about', async () => {
    const page = await loadCorpusPage({page: 'chal1-figma3', design: 'figma3-tagged-nodes'})
    const measured = await measurePage({page, strategy: KEPT_TEXT})

    expect(measured.score.page).toBe('chal1-figma3')
    expect(readOldRate(measured.score.placed)).toBeGreaterThan(REFERENCE_RATE['chal1-figma3'] ?? 1)
    expect(measured.recall).toBeGreaterThan(0.87)
    const familyPointCeiling = 0.3
    const saysNothing = 0
    const familyPoint = measured.fitted.weights.family / measured.fitted.weights.geometry
    expect(familyPoint).toBeGreaterThan(saysNothing)
    expect(familyPoint).toBeLessThan(familyPointCeiling)

    const everyGoldPartner = 1
    expect(measured.seatsAcrossFamilies).toBe(saysNothing)
    expect(measured.recall).toBeLessThan(everyGoldPartner)
    expect(measured.goldDroppedWithinAFamily).toBe(saysNothing)
  })
})
