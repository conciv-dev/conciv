import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {printedDiff, printedRun, readRunConfig, runConfigured} from '../utils/design-knobs.js'
import {Effect, Result} from 'effect'

describe('one command settles a target, prints what it found, and scores it so a changed knob is measured', () => {
  const TARGET = {route: '/chal1-figma', design: {file: 'figma-tagged-nodes', node: '408:1198'}}

  const NOTHING = 0

  it('prints the counts, one joined departure per finding and what it could not do, and a changed nearness moves the score it prints', async () => {
    const base = await Effect.runPromise(readRunConfig({target: TARGET}))
    const challenger = await Effect.runPromise(
      readRunConfig({target: TARGET, pairing: {nearness: [{use: 'intersection-over-union'}]}}),
    )

    const ran = await runConfigured({config: base, directory: tempDir('design-print-base-')})
    const challenged = await runConfigured({config: challenger, directory: tempDir('design-print-iou-')})

    const printed = printedRun(ran).join('\n')
    expect(printed).toContain('nearness=modal-centre-offset>normalized-gaussian-wasserstein')
    expect(
      printed,
      'the solve line names what was paired on each side beside what was not, because unpaired alone was a subtraction that went negative whenever the cover added a join',
    ).toMatch(/solve edges=\d+ paired=\d+\/\d+ matched=\d+ tentative=\d+ lost=\d+ orphan=\d+ unpaired=\d+\/\d+/)
    expect(printed).toMatch(/score key=[\d.]+ decided=[\d.]+ agreed=[\d.]+/)
    expect(printed).toContain('reach unserved 0 unreached 1 unread 0 unexpressible 0')
    expect(printed).toContain('unreached the source pairing:')
    expect(ran.findings.length).toBeGreaterThan(NOTHING)
    for (const finding of ran.findings) expect(printed).toContain(`departs ${finding.design}/${finding.page}`)

    expect(challenged.score.key).not.toBe(ran.score.key)
    expect(printedRun(challenged).join('\n')).toContain('nearness=intersection-over-union')

    const diff = printedDiff({base: ran, challenger: challenged}).join('\n')
    expect(diff).toContain(`counts:`)
    expect(diff).toMatch(/matched {7}\d+ -> \d+/)
    expect(diff).toMatch(/rank: (challenger|base|neither), by [\d.]+/)
    expect(diff).toMatch(/findings that moved: \d+ of \d+/)

    const refused = await Effect.runPromise(Effect.result(readRunConfig({target: TARGET, tolerances: {lengthPx: 4}})))
    expect(Result.isFailure(refused)).toBe(true)
    expect(Result.isFailure(refused) && refused.failure.message).toContain('read by the scorers and the readers')
  })
})
