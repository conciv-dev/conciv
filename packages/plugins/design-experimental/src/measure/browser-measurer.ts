import type {Context as PluginContext} from '@conciv/backend-plugin-api/effect/plugin'
import {Definition as PageDefinition} from '@conciv/protocol/page'
import {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import {Effect, Layer, Option} from 'effect'
import {z} from 'zod'
import {designErrors, type DesignError} from '../errors/errors.js'
import type {CssomNode, DomNode, Measured} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import type {Deadline, Tree, Unserved} from '../model/tree.js'
import {MEASURE_OPERATION, MeasurementSchema, type Measurement} from '../page/measurement.js'
import {STAMPS_OPERATION, StampingSchema, type PageStamp} from '../page/stamps.js'
import {Measurer, type Reading} from '../services/measurer.js'
import type {CallerSession} from '../services/session.js'
import type {PageRef} from '../tools/schemas.js'

export type Pages = Pick<PluginContext, 'rpc' | 'browserTabs'>

const NOTHING_UNSERVED = 0

const NO_PROBES = 0

const UNANSWERED = 'the page did not answer inside the time this call had left to measure it'

const pendingWidths = (widths: readonly number[]): readonly Ref[] =>
  widths.map((width) => ({model: 'dom', key: `width:${width}`}))

const unansweredWidths = (widths: readonly number[]): readonly Unserved[] =>
  widths.map((width) => ({width, instead: null, reason: UNANSWERED}))

const readDomTree = (root: DomNode): Tree<DomNode> => {
  const byKey: Record<string, DomNode> = {}
  const visit = (node: DomNode): void => {
    byKey[node.key] = node
    for (const child of node.children) visit(child)
  }
  visit(root)
  return {root, byKey}
}

const readCssomTree = (nodes: readonly CssomNode[], rootKey: string): Tree<CssomNode> | null => {
  const byKey: Record<string, CssomNode> = Object.fromEntries(nodes.map((node) => [node.key, node]))
  const root = byKey[rootKey]
  return root === undefined ? null : {root, byKey}
}

const readMeasured = (reading: Measurement): readonly Measured[] | null => {
  const measured = reading.measured.map((one): Measured | null => {
    const cssom = readCssomTree(one.cssom, one.dom.key)
    return cssom === null
      ? null
      : {width: one.width, interval: one.interval, dom: readDomTree(one.dom), cssom, stamps: one.stamps}
  })
  return measured.includes(null) ? null : measured.filter((one) => one !== null)
}

export const unreadable = (page: PageRef, detail: string) => designErrors.PAGE_GONE({page: `${page.route}: ${detail}`})

export const findTab = (ctx: {readonly browserTabs: Pick<Pages['browserTabs'], 'byId'>}, page: PageRef) => {
  const named = BrowserTab.shape.id.safeParse(page.tab)
  if (!named.success) return Effect.fail(designErrors.PAGE_GONE({page: page.tab}))
  return ctx.browserTabs.byId(named.data).pipe(Effect.mapError(() => designErrors.PAGE_GONE({page: page.tab})))
}

const browserMeasurer = (ctx: Pages): Measurer => ({
  read: (input) =>
    Effect.gen(function* () {
      const tab = yield* findTab(ctx, input.page)
      const answered = yield* ctx
        .rpc(PageDefinition)
        .operate({
          sessionId: input.session,
          tabId: tab.id,
          name: MEASURE_OPERATION,
          input: {widths: [...input.widths], boundaries: [...input.boundaries]},
          reading: true,
        })
        .pipe(
          Effect.mapError((error) => unreadable(input.page, error.message)),
          Effect.timeoutOption(input.deadline.ms),
        )
      if (Option.isNone(answered))
        return {
          value: [],
          complete: false,
          pending: pendingWidths(input.widths),
          unserved: unansweredWidths(input.widths),
          probes: NO_PROBES,
        } satisfies Reading
      const reading = MeasurementSchema.safeParse(answered.value)
      if (!reading.success) return yield* Effect.fail(unreadable(input.page, z.prettifyError(reading.error)))
      const measured = readMeasured(reading.data)
      if (measured === null)
        return yield* Effect.fail(unreadable(input.page, 'the page sent styles with no root element'))
      return {
        value: measured,
        complete: reading.data.unserved.length === NOTHING_UNSERVED,
        pending: [],
        unserved: reading.data.unserved,
        probes: reading.data.probes,
      } satisfies Reading
    }),
})

export const browserMeasurerLayer = (ctx: Pages): Layer.Layer<Measurer> => Layer.succeed(Measurer)(browserMeasurer(ctx))

export const readPageStamps = (
  ctx: Pages,
  input: {readonly session: CallerSession; readonly page: PageRef; readonly deadline: Deadline},
): Effect.Effect<readonly PageStamp[], DesignError> =>
  Effect.gen(function* () {
    const tab = yield* findTab(ctx, input.page)
    const answered = yield* ctx
      .rpc(PageDefinition)
      .operate({sessionId: input.session, tabId: tab.id, name: STAMPS_OPERATION, input: {}, reading: true})
      .pipe(
        Effect.mapError((error) => unreadable(input.page, error.message)),
        Effect.timeoutOption(input.deadline.ms),
      )
    if (Option.isNone(answered)) return []
    const reading = StampingSchema.safeParse(answered.value)
    if (!reading.success) return yield* Effect.fail(unreadable(input.page, z.prettifyError(reading.error)))
    return reading.data.stamps
  })
