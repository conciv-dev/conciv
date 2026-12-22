import {tempDir} from '@internal/vitest-config/temp-dir'
import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {gradedAgainst, LABELLED_PLAYGROUND, printedGrade, readJudgement, type GradedRun} from '../utils/grade/grade.js'
import {askedThroughTools} from '../utils/grade/through-tools.js'
import {PLAYGROUND_PAIRS} from '../utils/playground/playground-pair.js'

describe('the playground is graded through the tools an agent calls, against the judgement a person wrote', () => {
  const REPORTED = 115

  const REAL = 85

  const WRONG_NODE = 3

  const FALSE = 27

  const NONE = 0

  it('asks design_get and design_check for all four pairs, scores the departures they answer with, and reads the two fractions the document states while accounting for every finding', async () => {
    const runs: GradedRun[] = []
    for (const pair of PLAYGROUND_PAIRS) {
      const answers = await Effect.runPromise(askedThroughTools({pair, directory: tempDir('design-graded-')}))

      expect(
        answers.get.regions.map((one) => one.region.key),
        `design_get answered for the region ${pair.variant} governs, with nothing live to reach`,
      ).toEqual([pair.design.node])
      expect(answers.get.unreached, `the ${pair.variant} design was read from its recording`).toEqual([])
      expect(answers.check.verdict, `design_check reached a verdict on ${pair.variant}`).toBe('broken')
      expect(
        answers.check.departures.length,
        'the answer carries the joined departures the grade reads, rather than an internal structure',
      ).toBeGreaterThan(NONE)

      runs.push({route: pair.route, width: pair.width, departures: answers.check.departures})
    }

    const judgement = await Effect.runPromise(readJudgement(LABELLED_PLAYGROUND))
    const grade = gradedAgainst({judgement, runs})

    expect(grade.unsettled, 'every pair the judgement names was settled').toEqual([])
    expect(
      grade.runs.map((run) => run.violated),
      'each pair reports the count the document recorded for it',
    ).toEqual(judgement.runs.map((run) => run.violated))

    const reported = grade.runs.reduce((held, run) => held + run.violated, NONE)
    const real = grade.runs.reduce((held, run) => held + run.real + run.ambiguous - run.ambiguousFalse, NONE)
    const wrongNode = grade.runs.reduce((held, run) => held + run.wrongNode, NONE)
    const asFalse = grade.runs.reduce((held, run) => held + run.false + run.ambiguousFalse, NONE)
    const unaccounted = grade.runs.flatMap((run) => run.unaccounted)
    const gone = grade.runs.flatMap((run) => run.gone)

    expect(reported, 'the four calls report the 115 findings the document scored').toBe(REPORTED)
    expect(real, 'the findings the judgement calls real are all still reported').toBe(REAL)
    expect(wrongNode, 'the three that name a real departure at the wrong node are all still reported').toBe(WRONG_NODE)
    expect(asFalse, 'the twenty-seven the judgement calls false are all still reported').toBe(FALSE)
    expect(gone, 'no finding the judgement names has gone').toEqual([])
    expect(
      unaccounted,
      'every finding these calls report is covered by a label, so the grade scores nothing nobody has judged',
    ).toEqual([])

    const printed = printedGrade(grade).join('\n')

    expect(printed).toContain('predictions: 2 named, 1 named at the wrong node, 3 missed, 0 nobody has judged yet')
    expect(printed).toContain('findings: 115 reported (judged 115)')
    expect(printed).toContain('unaccounted, which no label covers and a person must judge next: 0')
  })
})
