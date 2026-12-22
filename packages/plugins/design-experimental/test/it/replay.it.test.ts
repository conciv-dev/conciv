import {SessionId} from '@conciv/protocol/schema/session-id'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {settleTarget} from '../../src/pairing/settle.js'
import {GET_DEADLINE, PAGE_WIDTHS} from '../../src/pairing/tolerances.js'
import {MappingStore} from '../../src/services/mapping-store.js'
import type {DesignRef} from '../../src/tools/schemas.js'
import {CORPUS_TAB} from '../utils/corpus/measurer.js'
import {corpusSettleServices} from '../utils/corpus-settle.js'

describe('a pair settled again from the reading a run recorded, with no browser to measure', () => {
  const PROJECT = '/repo'

  const ROUTE = '/chal1-figma3'

  const DESIGN: DesignRef = {file: 'figma3-tagged-nodes', node: '0:1'}

  const SESSION = SessionId.make('ses_replay')

  const DESIGN_WIDTH = 1440

  const settle = (input: {readonly directory: string; readonly pageFromStore: boolean}) =>
    Effect.runPromise(
      Effect.gen(function* () {
        const store = yield* MappingStore
        const settled = yield* settleTarget({
          session: SESSION,
          designs: [DESIGN],
          document: null,
          page: {route: ROUTE, tab: CORPUS_TAB},
          region: null,
          widths: PAGE_WIDTHS,
          boundaries: [],
          deadline: GET_DEADLINE,
        })
        const recorded = yield* store.recorded({route: ROUTE})
        return {settled, recorded}
      }).pipe(
        Effect.provide(
          corpusSettleServices({project: PROJECT, directory: input.directory, pageFromStore: input.pageFromStore}),
        ),
        Effect.scoped,
        Effect.orDie,
      ),
    )

  it('reads back the page the run measured, and answers with the same edges and the same verdicts', async () => {
    const directory = tempDir('design-replay-')

    const live = await settle({directory, pageFromStore: false})
    const replayed = await settle({directory, pageFromStore: true})

    expect(live.settled.paired).toBe(true)
    expect(live.recorded?.state).toBe('read')
    expect(live.recorded?.state === 'read' ? live.recorded.said.measured.length : 0).toBeGreaterThan(0)

    expect(replayed.settled.page?.root).toEqual(live.settled.page?.root)
    expect(replayed.settled.cssom?.byKey).toEqual(live.settled.cssom?.byKey)
    expect(replayed.settled.readings.map((one) => one.width)).toEqual(live.settled.readings.map((one) => one.width))
    expect(replayed.settled.readings.map((one) => one.interval)).toEqual(
      live.settled.readings.map((one) => one.interval),
    )
    expect(live.settled.unserved).toEqual([])
    expect(replayed.settled.unserved).toEqual(live.settled.unserved)

    expect(replayed.recorded?.state).toBe('read')
    expect(replayed.recorded?.run).toBe(live.recorded?.run)

    expect(replayed.settled.value.edges).toEqual(live.settled.value.edges)
    expect(replayed.settled.value.standings).toEqual(live.settled.value.standings)
    expect(replayed.settled.value.revision).toEqual(live.settled.value.revision)
    expect(replayed.settled.value.fingerprints).toEqual(live.settled.value.fingerprints)
    expect(replayed.settled.value.edges.every((edge) => 'cover' in edge === (edge.cover !== undefined))).toBe(true)
  })

  it('says the store holds no reading of a route no run recorded, instead of settling from a default', async () => {
    const replayed = await settle({directory: tempDir('design-unrecorded-'), pageFromStore: true})

    expect(replayed.recorded).toBe(null)
    expect(replayed.settled.paired).toBe(false)
    expect(replayed.settled.page).toBe(null)
    expect(replayed.settled.readings).toEqual([])
    expect(replayed.settled.unserved).toEqual([
      {
        width: DESIGN_WIDTH,
        instead: null,
        reason: expect.stringContaining('no run in the store recorded a reading of this page'),
      },
    ])
    expect(replayed.settled.complete).toBe(false)
  })
})
