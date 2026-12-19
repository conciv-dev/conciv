import {appendFile, writeFile} from 'node:fs/promises'
import {describe, expect, it} from 'vitest'
import {KEPT_TEXT, TEXT_STRATEGIES} from '../../src/pairing/text.js'
import {corpusDirectory, loadCorpus} from '../../src/corpus/corpus.js'
import {formatAblated, formatCorpusResult, measureCorpus, readOldRate, REFERENCE_RATE} from '../utils/corpus-bench.js'

describe('the corpus bench', () => {
  it.for([...TEXT_STRATEGIES])('scores all nine pages with %s text and writes down what happened', async (strategy) => {
    expect(TEXT_STRATEGIES.at(0)).toBe(KEPT_TEXT)
    const pages = await loadCorpus()
    const measured = await measureCorpus(strategy)
    const written = `${corpusDirectory}RESULT.md`
    if (strategy === KEPT_TEXT) await writeFile(written, formatCorpusResult(measured))
    await appendFile(written, formatAblated({strategy, measured}))

    const labelled = measured.reduce(
      (total, one) => total + one.score.placed.matched + one.score.placed.missed + one.score.placed.error,
      0,
    )
    expect(measured.map((one) => one.score.page)).toEqual(pages.map((page) => page.page))
    expect(labelled).toBe(pages.reduce((total, page) => total + page.gold.length, 0))
    expect(measured.every((one) => one.recall > 0.87)).toBe(true)
    if (strategy !== KEPT_TEXT) return

    const beaten = measured.filter((one) => readOldRate(one.score.placed) > (REFERENCE_RATE[one.score.page] ?? 1))
    expect(beaten.map((one) => one.score.page)).toEqual([
      'chal1-figma2',
      'chal1-figma3',
      'tag2-figma5-2',
      'tag2-figma5-2-div',
    ])
    expect(measured.every((one) => one.fitted.weights.geometry > one.fitted.weights.family)).toBe(true)
  })
})
