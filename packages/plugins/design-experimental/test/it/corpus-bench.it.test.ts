import {writeFile} from 'node:fs/promises'
import {describe, expect, it} from 'vitest'
import {corpusDirectory, loadCorpus} from '../utils/corpus.js'
import {formatCorpusResult, measureCorpus, readOldRate, REFERENCE_RATE} from '../utils/corpus-bench.js'

describe('the corpus bench', () => {
  it('scores all nine pages, beats the reference on four of them, and writes down what happened', async () => {
    const pages = await loadCorpus()
    const measured = await measureCorpus()
    await writeFile(`${corpusDirectory}RESULT.md`, formatCorpusResult(measured))

    const labelled = measured.reduce(
      (total, one) => total + one.score.placed.matched + one.score.placed.missed + one.score.placed.error,
      0,
    )
    expect(measured.map((one) => one.score.page)).toEqual(pages.map((page) => page.page))
    expect(labelled).toBe(pages.reduce((total, page) => total + page.gold.length, 0))

    const beaten = measured.filter((one) => readOldRate(one.score.placed) > (REFERENCE_RATE[one.score.page] ?? 1))
    expect(beaten.map((one) => one.score.page)).toEqual([
      'chal1-figma2',
      'chal1-figma3',
      'tag2-figma5-2',
      'tag2-figma5-2-div',
    ])
    expect(measured.every((one) => one.recall > 0.87)).toBe(true)
    expect(measured.every((one) => one.fitted.weights.geometry > one.fitted.weights.family)).toBe(true)
  })
})
