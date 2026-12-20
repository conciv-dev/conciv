import {appendFile, writeFile} from 'node:fs/promises'
import {corpusDirectory, loadCorpus} from '../src/corpus/corpus.js'
import {KEPT_TEXT, TEXT_STRATEGIES} from '../src/pairing/text.js'
import {
  formatAblated,
  formatCorpusResult,
  measureCorpus,
  readOldRate,
  REFERENCE_RATE,
} from '../test/utils/corpus-bench.js'

const written = `${corpusDirectory}RESULT.md`
const pages = await loadCorpus()

for (const strategy of TEXT_STRATEGIES) {
  const measured = await measureCorpus(strategy)
  if (strategy === KEPT_TEXT) await writeFile(written, formatCorpusResult(measured))
  await appendFile(written, formatAblated({strategy, measured}))
  const beaten = measured.filter((one) => readOldRate(one.score.placed) > (REFERENCE_RATE[one.score.page] ?? 1))
  const labelled = measured.reduce(
    (total, one) => total + one.score.placed.matched + one.score.placed.missed + one.score.placed.error,
    0,
  )
  const gold = pages.reduce((total, page) => total + page.gold.length, 0)
  process.stdout.write(
    `${strategy}: ${labelled}/${gold} labelled, beats the reference on ${beaten.length} of ${measured.length} pages\n`,
  )
}

process.stdout.write(`written: ${written}\n`)
