import {tempDir} from '@internal/vitest-config/temp-dir'
import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {readRunConfig, runConfigured} from '../utils/design-knobs.js'
import {gradedAgainst, LABELLED_PLAYGROUND, printedGrade, readJudgement, type GradedRun} from '../utils/grade/grade.js'
import {PLAYGROUND_PAIRS} from '../utils/playground/playground-pair.js'

describe('the playground is graded against the judgement a person wrote, from its recordings alone', () => {
  const REPORTED = 115

  const REAL = 85

  const WRONG_NODE = 3

  const FALSE = 27

  const NONE = 0

  it('settles all four pairs from their recordings and reads the two fractions the document states, accounting for every finding it reports', async () => {
    const runs: GradedRun[] = []
    for (const pair of PLAYGROUND_PAIRS) {
      const config = await Effect.runPromise(
        readRunConfig({target: {route: pair.route, design: pair.design, widths: [pair.width]}}),
      )
      const record = await runConfigured({config, directory: tempDir('design-graded-')})
      expect(record.paired, `the ${pair.variant} pair settles from its recording, with nothing live to reach`).toBe(
        true,
      )
      runs.push({route: pair.route, width: pair.width, departures: record.departures})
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

    expect(reported, 'the four runs report the 115 findings the document scored').toBe(REPORTED)
    expect(real, 'the findings the judgement calls real are all still reported').toBe(REAL)
    expect(wrongNode, 'the three that name a real departure at the wrong node are all still reported').toBe(WRONG_NODE)
    expect(asFalse, 'the twenty-seven the judgement calls false are all still reported').toBe(FALSE)
    expect(gone, 'no finding the judgement names has gone').toEqual([])
    expect(
      unaccounted,
      'every finding these runs report is covered by a label, so the grade scores nothing nobody has judged',
    ).toEqual([])

    const printed = printedGrade(grade).join('\n')

    expect(printed).toContain('predictions: 2 named, 1 named at the wrong node, 3 missed, 0 nobody has judged yet')
    expect(printed).toContain('findings: 115 reported (judged 115)')
    expect(printed).toContain('unaccounted, which no label covers and a person must judge next: 0')
  })
})
