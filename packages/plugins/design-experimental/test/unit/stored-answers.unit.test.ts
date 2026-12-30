import {readFileSync} from 'node:fs'
import {describe, expect, it} from 'vitest'
import {PAIRED_STATES} from '../../src/model/mapping.js'
import type {StoredAnswers} from '../utils/stored-answers.js'
import {hintsThatStillFit, STORED_ANSWER_INVARIANTS, StoredAnswersSchema} from '../utils/stored-answers.js'

describe('the answers the design store holds', () => {
  it('are true of themselves, and the corpus holds what would make each check fail', () => {
    const NOTHING = 0
    const FIRST_ROW = 0
    const ONE_PIXEL_PAST_THE_INTERVAL = 1
    const ONE_MORE_THAN_WAS_WEIGHED = 1
    const NOT_THE_CONFIDENCE_IT_WAS_FILED_AT = 0.5

    const readingsWithoutARun = (revisions: readonly number[]) =>
      revisions.map((revision) => `revision ${revision} has no run row, and 1 rows name it, in readings`)

    const stillOpen: Readonly<Record<string, readonly string[]>> = {
      'a cover a row names is a cover that row sits in': [
        'revision 454 cover dom:/S0QHjA/-zU27w/496jZQ/_uii0Q/X1lxzg/DalaQw/VUNBfA: 0 rows at level 0 of 1, at levels 1 and standing lost',
      ],
      'a stored row names a run the store holds': [
        'revision 205 has no run row, and 54 rows name it, in findings and unexplained and readings and assets',
        ...readingsWithoutARun([180, 181, 182, 183, 184, 185, 186, 187, 188, 189, 190, 191, 192, 193, 194]),
        ...readingsWithoutARun([206, 207, 208, 209, 210, 211, 212, 213]),
      ],
      'a reported tally counts the readings the store kept': [
        'revision 432: deltasReported 47 against 44 readings kept, honoured 9 against 9, violated 23 against 23, advisory 15 against 12',
        'revision 456: deltasReported 47 against 44 readings kept, honoured 8 against 8, violated 21 against 21, advisory 18 against 15',
      ],
    }

    const reads: Readonly<Record<string, number>> = {
      'a count of nodes counts design nodes': 8,
      'a cause names the cause it was minted from': 250,
      'a statement names the statement it was minted from': 232,
      'a reading was taken at widths its own interval holds': 250,
      'a reading states one page pairing': 250,
      'a cover a row names is a cover that row sits in': 109,
      'a stored row names a run the store holds': 379,
      'a reported tally counts the readings the store kept': 8,
      'an unexplained region has something unexplained in it': 96,
    }

    const stored = StoredAnswersSchema.parse(
      JSON.parse(readFileSync('test/fixtures/stored-answers/corpus.json', 'utf8')),
    )

    expect(stored.revisions).toEqual([205, 372, 382, 396, 398, 432, 454, 456, 523])
    expect({
      runs: stored.runs.length,
      edges: stored.edges.length,
      findings: stored.findings.length,
      unexplained: stored.unexplained.length,
      readings: stored.readings.length,
      assets: stored.assets.length,
    }).toEqual({runs: 8, edges: 381, findings: 250, unexplained: 96, readings: 32, assets: 1})

    const names = STORED_ANSWER_INVARIANTS.map((invariant) => invariant.name)
    expect(new Set(names)).toEqual(new Set(Object.keys(reads)))
    expect(Object.keys(stillOpen).filter((name) => !names.includes(name))).toEqual([])

    for (const invariant of STORED_ANSWER_INVARIANTS) {
      expect(invariant.reads(stored), `${invariant.name} reads nothing, so it cannot fail`).toBeGreaterThan(NOTHING)
      expect(invariant.reads(stored), invariant.name).toBe(reads[invariant.name])
      expect(invariant.holds(stored), invariant.name).toEqual(stillOpen[invariant.name] ?? [])
    }

    type Finding = StoredAnswers['findings'][number]

    const editedFinding = (at: number, change: (row: Finding) => Finding): StoredAnswers => ({
      ...stored,
      findings: stored.findings.map((row, index) => (index === at ? change(row) : row)),
    })

    const BLEEDS_FILED_UNDER_AN_EDGE = 3
    const ESCAPES_FILED_UNDER_A_SENTENCE = 15
    expect(
      hintsThatStillFit(stored).length,
      'a stored hint the current vocabulary cannot read is a reading the statement check skips in silence, and the two the vocabulary cannot carry are the bleeds filed under the edge it coarsened, an axis naming no sides, and the escapes filed under a sentence, a sentence being no reading: both are refiled away by the store and re-read on the next check of their regions',
    ).toBe(stored.findings.length - BLEEDS_FILED_UNDER_AN_EDGE - ESCAPES_FILED_UNDER_A_SENTENCE)

    const breaks: Readonly<Record<string, StoredAnswers>> = {
      'a cause names the cause it was minted from': editedFinding(FIRST_ROW, (row) => ({
        ...row,
        verdict: 'honoured-but-not-the-verdict-it-was-minted-with',
      })),
      'a statement names the statement it was minted from': editedFinding(FIRST_ROW, (row) => ({
        ...row,
        statedKey: 'a-node-the-statement-was-not-minted-from',
      })),
      'a reading was taken at widths its own interval holds': editedFinding(FIRST_ROW, (row) => ({
        ...row,
        widths: [...row.widths, row.widthTo + ONE_PIXEL_PAST_THE_INTERVAL],
      })),
      'a reading states one page pairing': editedFinding(FIRST_ROW, (row) => ({
        ...row,
        pageConfidence: NOT_THE_CONFIDENCE_IT_WAS_FILED_AT,
      })),
      'an unexplained region has something unexplained in it': {
        ...stored,
        unexplained: stored.unexplained.map((row, index) =>
          index === FIRST_ROW ? {...row, differing: row.pixels + ONE_MORE_THAN_WAS_WEIGHED} : row,
        ),
      },
    }

    for (const invariant of STORED_ANSWER_INVARIANTS) {
      const broken = breaks[invariant.name]
      if (broken === undefined) continue
      expect(
        invariant.holds(broken).length,
        `${invariant.name} does not fail on a row edited to break it`,
      ).toBeGreaterThan(invariant.holds(stored).length)
    }

    const rowsOutnumberTheirNodes = stored.revisions.filter((revision) => {
      const seated = stored.edges.filter((edge) => edge.revision === revision && PAIRED_STATES.includes(edge.state))
      return seated.length > new Set(seated.map((edge) => edge.leftKey)).size
    })
    expect(
      rowsOutnumberTheirNodes,
      'no corpus revision seats one design node on several page elements, so counting rows instead of design nodes would pass',
    ).toEqual([372, 396, 432, 454, 456, 523])

    expect(stored.findings.filter((row) => row.answered === 'absent')).toEqual([])
    expect(stored.findings.filter((row) => row.pictured === 'crops').length).toBe(194)
  })
})
