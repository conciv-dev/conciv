import {existsSync} from 'node:fs'
import {describe, expect, it} from 'vitest'
import {signedRank, signedRankFromSignsAlone} from '../utils/signed-rank.js'
import {askLadder, openLadder, seededUniform} from '../utils/thresholdout.js'
import {
  AXES,
  CORPUS_PAGES,
  corpusScorer,
  FEWER_MISSEATS,
  inGroup,
  leaveOnePageOut,
  MORE_SEATS,
  type PageScore,
  pooled,
  poolHeldOut,
  poolShipped,
  type Prefers,
  readContest,
  readRate,
  readSensitivity,
  readUnmisseatedRate,
  SELECTION_ROUNDS,
  SHIPPED_SETTING,
} from '../utils/held-out.js'

describe('the corpus rate is measured against the pages its constants were not selected on', () => {
  it('ranks paired differences, bounds a comparison known only by its signs, and then answers from the public split until the reserve disagrees', () => {
    expect(signedRank([0, 0, 0, 0, 0, 0, 0, 0, 0]), 'nine pages that do not move carry no evidence either way').toEqual(
      {
        pairs: 9,
        compared: 0,
        ties: 9,
        positives: 0,
        negatives: 0,
        positiveRanks: 0,
        negativeRanks: 0,
        statistic: 0,
        p: 1,
      },
    )

    const oneSided = signedRank([3, 1, 4, 2])
    expect({statistic: oneSided.statistic, positives: oneSided.positives, p: oneSided.p}).toEqual({
      statistic: 0,
      positives: 4,
      p: 2 / 2 ** 4,
    })

    const mixed = signedRank([2, -1, 3, 0, -4])
    expect({compared: mixed.compared, ties: mixed.ties, statistic: mixed.statistic}).toEqual({
      compared: 4,
      ties: 1,
      statistic: 5,
    })

    const tied = signedRank([1, 1, -1, 2])
    expect(tied.positiveRanks + tied.negativeRanks, 'mid-ranks still sum to the ranks of four differences').toBe(10)

    const runs = signedRankFromSignsAlone({better: 20, worse: 0, ties: 7})
    expect(
      {compared: runs.compared, ties: runs.ties, statistic: runs.statistic, p: runs.p},
      'twenty of the text arm twenty-seven permutation runs better and none worse, ranking its losses largest',
    ).toEqual({compared: 20, ties: 7, statistic: 0, p: 2 / 2 ** 20})

    const pages = signedRankFromSignsAlone({better: 7, worse: 0, ties: 2})
    expect(
      pages.p,
      'the same twenty runs are three draws of nine pages, so at the page the paired unit is, seven move and none against',
    ).toBe(2 / 2 ** 7)

    expect(
      signedRankFromSignsAlone({better: 5, worse: 0, ties: 4}).p,
      'five of nine pages moving one way is the most this corpus can say, and it does not reach five in a hundred',
    ).toBeGreaterThan(0.05)

    expect(
      signedRankFromSignsAlone({better: 6, worse: 0, ties: 3}).p,
      'six pages moving one way is the bar a change has to clear on nine pages, whatever its size',
    ).toBeLessThan(0.05)

    const rules = {tolerance: 4, noise: 1, budget: 2, uniform: seededUniform(20_270_101)}
    const agreeing = askLadder({
      held: openLadder(rules),
      rules,
      asked: 'a change worth one seat',
      onPublic: 2_163,
      onReserve: 2_164,
    })
    const [first] = agreeing.answers
    expect({from: first?.from, spent: agreeing.spent}, 'a question the two splits agree on costs nothing').toEqual({
      from: 'public',
      spent: 0,
    })

    const disagreeing = askLadder({
      held: agreeing,
      rules,
      asked: 'a change worth eighty seats on the public split alone',
      onPublic: 2_163,
      onReserve: 2_083,
    })
    expect(disagreeing.spent, 'a question the two splits disagree on charges the reserve').toBe(1)
    expect(disagreeing.answers.at(-1)?.from).toBe('reserve')

    const spent = [1, 2, 3].reduce(
      (held, at) => askLadder({held, rules, asked: `question ${String(at)}`, onPublic: 2_163, onReserve: 2_000 + at}),
      disagreeing,
    )
    expect(spent.answers.at(-1)?.from, 'the ladder refuses once its budget is gone rather than answering anyway').toBe(
      'refused',
    )
  })

  const CORPUS = process.env.DESIGN_CORPUS ?? null
  const whenCorpus = CORPUS !== null && existsSync(CORPUS) ? it : it.skip

  whenCorpus(
    'reselects the fitted constants on eight pages and scores the ninth with them',
    async () => {
      const cache = new Map<string, PageScore>()
      const score = corpusScorer({corpus: CORPUS ?? '', cache})

      const shipped: Record<string, PageScore> = {}
      for (const page of CORPUS_PAGES) shipped[page.page] = await score({page, setting: SHIPPED_SETTING})
      const everyShipped = CORPUS_PAGES.flatMap((page) => {
        const one = shipped[page.page]
        return one === undefined ? [] : [{page, one}]
      })
      const ofGroup = (group: string) =>
        pooled(everyShipped.filter((entry) => entry.page.group === group).map((entry) => entry.one))
      console.log(
        'shipped',
        JSON.stringify(
          {
            perPage: shipped,
            pooled: pooled(everyShipped.map((entry) => entry.one)),
            rate: readRate(pooled(everyShipped.map((entry) => entry.one))),
            unmisseatedRate: readUnmisseatedRate(pooled(everyShipped.map((entry) => entry.one))),
            tagged: {
              ...ofGroup('tagged'),
              rate: readRate(ofGroup('tagged')),
              unmisseatedRate: readUnmisseatedRate(ofGroup('tagged')),
            },
            div: {
              ...ofGroup('div'),
              rate: readRate(ofGroup('div')),
              unmisseatedRate: readUnmisseatedRate(ofGroup('div')),
            },
          },
          null,
          1,
        ),
      )

      const total = pooled(everyShipped.map((entry) => entry.one))
      expect(total.labels, 'the corpus no longer holds the labels this report was measured over').toBe(2_371)
      expect(
        total.correct,
        'the shipped setting seats fewer labels than the run this report was measured on',
      ).toBeGreaterThanOrEqual(2_163)
      expect(
        total.wrong,
        'the shipped setting misseats more labels than the run this report was measured on',
      ).toBeLessThanOrEqual(71)

      console.log('sensitivity', JSON.stringify(await readSensitivity({score}), null, 1))

      const contests: Record<string, unknown> = {}
      for (const axis of AXES)
        for (const candidate of axis.along(SHIPPED_SETTING)) {
          if (candidate === SHIPPED_SETTING) continue
          const differences = await readContest({score, against: candidate})
          contests[`${axis.name}=${axis.shown(candidate)}`] = {differences, test: signedRank(differences)}
        }
      console.log('contests', JSON.stringify(contests, null, 1))

      const reportFolds = async (named: string, prefers: Prefers) => {
        const folds = await leaveOnePageOut({
          pages: CORPUS_PAGES,
          from: SHIPPED_SETTING,
          axes: AXES,
          rounds: SELECTION_ROUNDS,
          prefers,
          score,
        })
        console.log(
          `folds ${named}`,
          JSON.stringify(
            folds.map((fold) => ({
              page: fold.page.page,
              group: fold.page.group,
              moves: fold.moves,
              heldOut: fold.heldOut,
              shipped: fold.shipped,
              seats: fold.heldOut.correct - fold.shipped.correct,
              misseats: fold.heldOut.wrong - fold.shipped.wrong,
            })),
            null,
            1,
          ),
        )
        console.log(
          `heldOut ${named}`,
          JSON.stringify(
            {
              pooled: {heldOut: poolHeldOut(folds), shipped: poolShipped(folds)},
              rate: {heldOut: readRate(poolHeldOut(folds)), shipped: readRate(poolShipped(folds))},
              unmisseatedRate: {
                heldOut: readUnmisseatedRate(poolHeldOut(folds)),
                shipped: readUnmisseatedRate(poolShipped(folds)),
              },
              tagged: {
                heldOut: readUnmisseatedRate(poolHeldOut(inGroup(folds, 'tagged'))),
                shipped: readUnmisseatedRate(poolShipped(inGroup(folds, 'tagged'))),
              },
              div: {
                heldOut: readUnmisseatedRate(poolHeldOut(inGroup(folds, 'div'))),
                shipped: readUnmisseatedRate(poolShipped(inGroup(folds, 'div'))),
              },
              seatsSignedRank: signedRank(folds.map((fold) => fold.heldOut.correct - fold.shipped.correct)),
              misseatsSignedRank: signedRank(folds.map((fold) => fold.shipped.wrong - fold.heldOut.wrong)),
              solves: cache.size,
            },
            null,
            1,
          ),
        )
      }

      await reportFolds('by more seats', MORE_SEATS)
      await reportFolds('by fewer misseats', FEWER_MISSEATS)
    },
    7_200_000,
  )
})
