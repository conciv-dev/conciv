import {SessionId} from '@conciv/protocol/schema/session-id'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {GET_DEADLINE, PAGE_WIDTHS} from '../../src/pairing/tolerances.js'
import {CORPUS_TAB, corpusMeasurer} from '../utils/corpus/measurer.js'
import {printedRun, readRunConfig, runConfigured} from '../utils/design-knobs.js'
import {LIVE_PAIRS, loadLiveMeasurement, readLiveDesign} from '../utils/live/live-pair.js'

describe('the knob loop settles the recorded pair of a real design and a real page, with nothing live to reach', () => {
  const [PAIR] = LIVE_PAIRS

  const DESIGN_NODES = 135

  const PAGE_NODES = 97

  const INTERVALS = 10

  const PROBES = 64

  const ACROSS_HINTS = 290

  const UNEVALUABLE = 144

  const EDGES = 156

  const KEY = 0.1161

  const PLACES = 4

  it('reproduces the pairing, the counts and the hints the live run recorded against this pair', async () => {
    expect(PAIR).toBeDefined()
    if (PAIR === undefined) return

    const design = await Effect.runPromise(readLiveDesign(PAIR))
    const said = await loadLiveMeasurement(PAIR)

    expect(Object.keys(design.byKey).length).toBe(DESIGN_NODES)
    expect(said.measured.length).toBe(INTERVALS)
    expect(said.probes).toBe(PROBES)
    expect(said.measured[0]?.dom.length).toBe(PAGE_NODES)

    const config = await Effect.runPromise(readRunConfig({target: {route: PAIR.route, design: PAIR.design}}))
    const record = await runConfigured({config, directory: tempDir('design-live-pair-')})

    expect(record.paired).toBe(true)
    expect(record.verdict).toBe('broken')
    expect(record.unreached).toEqual([])
    expect(record.unread).toEqual([])
    expect(record.unserved).toEqual([
      {width: 768, instead: 1280, reason: expect.stringContaining('probes left to pin')},
    ])
    expect(record.unpairedLeft + record.edges).toBe(DESIGN_NODES)
    expect(record.unpairedRight).toBe(0)
    expect(record.edges).toBe(EDGES)
    expect(record.tentative).toBe(57)
    expect(record.lost).toBe(0)
    expect(record.orphan).toBe(0)
    expect(record.score.key).toBeCloseTo(KEY, PLACES)

    expect(record.across).toEqual({
      intervals: INTERVALS,
      hints: ACROSS_HINTS,
      unevaluable: UNEVALUABLE,
      kinds: {escape: 77, 'painted-by': 25, flow: 58, pad: 31, type: 50, gap: 18, fill: 27, growth: 3, align: 1},
    })

    const printed = printedRun(record).join('\n')
    expect(printed).toContain(`run ${PAIR.design.file} ${PAIR.design.node} at ${PAIR.route}`)
    expect(printed).toContain(`across intervals=${String(INTERVALS)} hints=${String(ACROSS_HINTS)}`)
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
