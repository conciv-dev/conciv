import {z} from 'zod'
import type {EvlogError} from 'evlog'
import {Effect, Layer, Option} from 'effect'
import {designErrors} from '../errors/errors.js'
import type {PageRef} from '../tools/schemas.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import type {CallerSession} from '../services/session.js'
import {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import {Measurer, type Reading} from '../services/measurer.js'
import {Definition as PageDefinition} from '@conciv/protocol/page'
import {MEASURE_OPERATION, MeasurementSchema} from '../page/measurement.js'
import {nothingRead, readingOfSaid, sayUnserved, unreadable} from './reading.js'
import type {Context as PluginContext} from '@conciv/backend-plugin-api/effect/plugin'

export type Pages = Pick<PluginContext, 'rpc' | 'browserTabs'>

type TabId = BrowserTab['id']

type MeasureHost = {
  readonly byId: (tabId: TabId) => Effect.Effect<BrowserTab, EvlogError>
  readonly operate: (input: {
    readonly sessionId: CallerSession
    readonly tabId: TabId
    readonly name: string
    readonly input: {readonly widths: readonly number[]; readonly boundaries: readonly number[]}
    readonly reading: boolean
  }) => Effect.Effect<unknown, {readonly message: string}>
}

const UNANSWERED = 'the page did not answer inside the time this call had left to measure it'

const NO_WIDTH_INSTEAD = null

export const findTab = (ctx: {readonly browserTabs: Pick<Pages['browserTabs'], 'byId'>}, page: PageRef) => {
  const named = BrowserTab.shape.id.safeParse(page.tab)
  if (!named.success) return Effect.fail(designErrors.PAGE_GONE({page: page.tab}))
  return ctx.browserTabs.byId(named.data).pipe(Effect.mapError(() => designErrors.PAGE_GONE({page: page.tab})))
}

const browserMeasurer = (designSource: MeasureHost): Measurer => ({
  read: (input) =>
    Effect.gen(function* settle() {
      const tab = yield* findTab({browserTabs: {byId: designSource.byId}}, input.page)
      const answered = yield* designSource
        .operate({
          sessionId: input.session,
          tabId: tab.id,
          name: MEASURE_OPERATION,
          input: {widths: input.widths, boundaries: input.boundaries},
          reading: true,
        })
        .pipe(
          Effect.mapError((error) => unreadable(input.page, error.message)),
          Effect.timeoutOption(input.deadline.ms),
        )
      if (Option.isNone(answered)) {
        const nothing = nothingRead({widths: input.widths, instead: NO_WIDTH_INSTEAD, reason: UNANSWERED})
        yield* sayUnserved({route: input.page.route, unserved: nothing.unserved})
        return nothing
      }
      const said = MeasurementSchema.safeParse(answered.value)
      if (!said.success) return yield* Effect.fail(unreadable(input.page, z.prettifyError(said.error)))
      const grown = yield* readingOfSaid({page: input.page, said: said.data})
      const reading: Reading = {...grown, said: said.data}
      yield* Log.debug('design measured the page across the widths its intervals were established at', {
        route: input.page.route,
        tab: input.page.tab,
        asked: input.widths,
        boundaries: input.boundaries,
        widths: reading.value.map((one) => one.width),
        intervals: reading.value.length,
        probes: reading.probes,
      })
      return reading
    }).pipe(Effect.withSpan('design.measure')),
})

export const browserMeasurerLayer = (ctx: Pages): Layer.Layer<Measurer> =>
  Layer.succeed(Measurer)(
    browserMeasurer({
      byId: ctx.browserTabs.byId,
      operate: (input) =>
        ctx
          .rpc(PageDefinition)
          .operate({...input, input: {widths: [...input.input.widths], boundaries: [...input.input.boundaries]}}),
    }),
  )
