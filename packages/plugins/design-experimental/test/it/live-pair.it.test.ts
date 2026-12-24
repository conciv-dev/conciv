import {SessionId} from '@conciv/protocol/schema/session-id'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {PROBE_BUDGET} from '../../src/page/intervals.js'
import {GET_DEADLINE, PAGE_WIDTHS} from '../../src/pairing/tolerances.js'
import {CORPUS_TAB, corpusMeasurer} from '../utils/corpus/measurer.js'
import {printedRun, readRunConfig, runConfigured} from '../utils/design-knobs.js'
import type {RunRecord} from '../utils/design-run.js'
import {LIVE_PAIRS, loadLiveMeasurement, readLiveDesign} from '../utils/live/live-pair.js'

describe('the knob loop settles the recorded pair of a real design and a real page, with nothing live to reach', () => {
  const [PAIR] = LIVE_PAIRS

  const NONE = 0

  const RATE_FLOOR = 0

  const RATE_CEILING = 1

  const CLOCK_AND_TRACE_FACTS = ['at', 'checkout', 'traceId', 'designMs', 'measureMs', 'pairMs', 'totalMs']

  const readRecordedInputs = (record: RunRecord) => ({
    designHash: record.facts.designHash,
    pageHash: record.facts.pageHash,
  })

  const readSettlement = (record: RunRecord): Readonly<Record<string, unknown>> => ({
    ...record,
    facts: Object.fromEntries(Object.entries(record.facts).filter(([named]) => !CLOCK_AND_TRACE_FACTS.includes(named))),
  })

  const addedUp = (counts: Readonly<Record<string, number>>): number =>
    Object.values(counts).reduce((total, one) => total + one, NONE)

  it('settles the recorded pair the same way on two runs over the same recorded inputs, and counts that follow from those inputs', async () => {
    expect(PAIR).toBeDefined()
    if (PAIR === undefined) return

    const design = await Effect.runPromise(readLiveDesign(PAIR))
    const said = await loadLiveMeasurement(PAIR, [PAIR.stated])
    const designNodes = Object.keys(design.byKey).length
    const pageNodes = said.measured[NONE]?.dom.length ?? NONE

    expect(designNodes).toBeGreaterThan(NONE)
    expect(pageNodes).toBeGreaterThan(NONE)
    expect(said.measured.length).toBeGreaterThan(NONE)

    const checked = await loadLiveMeasurement(PAIR, PAGE_WIDTHS)
    const atPageWidths = await Effect.runPromise(
      corpusMeasurer.read({
        session: SessionId.make('ses_live_pair_checked'),
        page: {route: PAIR.route, tab: CORPUS_TAB},
        widths: PAGE_WIDTHS,
        boundaries: [],
        region: null,
        deadline: GET_DEADLINE,
      }),
    )

    expect(checked.measured.map((one) => one.width)).not.toEqual(said.measured.map((one) => one.width))
    expect(atPageWidths.value.map((one) => one.width)).toEqual(checked.measured.map((one) => one.width))

    const config = await Effect.runPromise(readRunConfig({target: {route: PAIR.route, design: PAIR.design}}))
    const first = await runConfigured({config, directory: tempDir('design-live-pair-first-')})
    const second = await runConfigured({config, directory: tempDir('design-live-pair-again-')})

    expect(readRecordedInputs(second)).toEqual(readRecordedInputs(first))
    expect(readSettlement(second)).toEqual(readSettlement(first))

    expect(first.paired).toBe(true)
    expect(first.verdict).toBe('broken')
    expect(first.unreached).toEqual([])
    expect(first.unread).toEqual([])
    expect(first.unserved).toEqual([{width: 768, instead: 1280, reason: expect.stringContaining('probes left to pin')}])
    expect(first.pairedLeft + first.unpairedLeft).toBe(designNodes)
    expect(first.unpairedLeft).toBeGreaterThanOrEqual(NONE)
    expect(first.unpairedRight).toBeGreaterThanOrEqual(NONE)
    expect(first.pairedLeft).toBeLessThanOrEqual(first.edges)
    expect(first.pairedRight).toBe(pageNodes)
    expect(first.edges).toBeGreaterThan(first.pairedLeft)
    expect(first.unpairedRight).toBe(NONE)
    expect(first.matched + first.tentative + first.lost + first.orphan).toBe(first.edges)
    expect(first.lost).toBe(NONE)
    expect(first.orphan).toBe(NONE)
    expect(first.across.intervals).toBe(said.measured.length)
    expect(first.across.hints).toBe(addedUp(first.across.kinds))
    expect(first.facts.widthProbes).toBe(said.probes)
    expect(said.probes).toBeGreaterThan(NONE)
    expect(said.probes).toBeLessThanOrEqual(PROBE_BUDGET)

    const decided = first.score.decided ?? Number.NaN
    const agreed = first.score.agreed ?? Number.NaN
    const key = first.score.key ?? Number.NaN

    expect(Number.isFinite(decided)).toBe(true)
    expect(Number.isFinite(agreed)).toBe(true)
    expect(Number.isFinite(key)).toBe(true)
    expect(decided).toBeGreaterThanOrEqual(RATE_FLOOR)
    expect(decided).toBeLessThanOrEqual(RATE_CEILING)
    expect(agreed).toBeGreaterThanOrEqual(RATE_FLOOR)
    expect(agreed).toBeLessThanOrEqual(RATE_CEILING)
    expect(key).toBeGreaterThanOrEqual(RATE_FLOOR)
    expect(key).toBeLessThanOrEqual(RATE_CEILING)
    expect(key).toBe(decided * agreed)
    expect(decided).toBe(first.matched / first.edges)

    const printed = printedRun(first).join('\n')
    expect(printed).toContain(`run ${PAIR.design.file} ${PAIR.design.node} at ${PAIR.route}`)
    expect(printed).toContain(`across intervals=${String(first.across.intervals)} hints=${String(first.across.hints)}`)
  })

  it('says a route nothing recorded was never recorded, rather than reporting a tab that closed', async () => {
    const reading = await Effect.runPromise(
      corpusMeasurer.read({
        session: SessionId.make('ses_live_pair'),
        page: {route: '/nothing-recorded-this', tab: CORPUS_TAB},
        widths: PAGE_WIDTHS,
        boundaries: [],
        region: null,
        deadline: GET_DEADLINE,
      }),
    )

    expect(reading.value).toEqual([])
    expect(reading.said).toBe(null)
    expect(reading.complete).toBe(false)
    expect(reading.unserved).toEqual(
      PAGE_WIDTHS.map((width) => ({
        width,
        instead: null,
        reason: expect.stringContaining('nothing recorded a reading of this route'),
      })),
    )
    expect(reading.unserved.every((one) => !one.reason.includes('no longer open'))).toBe(true)
  })
})
