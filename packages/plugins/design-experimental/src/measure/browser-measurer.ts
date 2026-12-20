import type {Context as PluginContext} from '@conciv/backend-plugin-api/effect/plugin'
import {Definition as PageDefinition} from '@conciv/protocol/page'
import {Effect, Layer, Option} from 'effect'
import {z} from 'zod'
import {designErrors, type DesignError} from '../errors/errors.js'
import type {CssomNode, DomNode, Measured} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import type {Answer, Deadline, Tree} from '../model/tree.js'
import {MEASURE_OPERATION, MeasurementSchema, type Measurement} from '../page/measurement.js'
import {STAMPS_OPERATION, StampingSchema, type PageStamp} from '../page/stamps.js'
import {Measurer} from '../services/measurer.js'
import type {PageRef} from '../tools/schemas.js'

export type Pages = Pick<PluginContext, 'rpc' | 'browserTabs'>

const NOTHING_MISSED = 0

const pendingWidths = (widths: readonly number[]): readonly Ref[] =>
  widths.map((width) => ({model: 'dom', key: `width:${width}`}))

const readDomTree = (root: DomNode): Tree<DomNode> => {
  const byKey: Record<string, DomNode> = {}
  const visit = (node: DomNode): void => {
    byKey[node.hash] = node
    for (const child of node.children) visit(child)
  }
  visit(root)
  return {root, byKey}
}

const readCssomTree = (nodes: readonly CssomNode[], rootHash: string): Tree<CssomNode> | null => {
  const byKey: Record<string, CssomNode> = Object.fromEntries(nodes.map((node) => [node.hash, node]))
  const root = byKey[rootHash]
  return root === undefined ? null : {root, byKey}
}

const readMeasured = (reading: Measurement): readonly Measured[] | null => {
  const measured = reading.measured.map((one): Measured | null => {
    const cssom = readCssomTree(one.cssom, one.dom.hash)
    return cssom === null ? null : {width: one.width, dom: readDomTree(one.dom), cssom}
  })
  return measured.includes(null) ? null : measured.filter((one) => one !== null)
}

const unreadable = (page: PageRef, detail: string) => designErrors.PAGE_GONE({page: `${page.route}: ${detail}`})

const findTab = (ctx: Pages, page: PageRef) =>
  Effect.gen(function* () {
    const sessions = yield* ctx.browserTabs.sessions()
    for (const sessionId of sessions) {
      const open = yield* ctx.browserTabs.list(sessionId)
      const tab = open.tabs.find((entry) => entry.id === page.tab)
      if (tab !== undefined) return {sessionId, tabId: tab.id}
    }
    return yield* Effect.fail(designErrors.PAGE_GONE({page: page.tab}))
  })

const browserMeasurer = (ctx: Pages): Measurer => ({
  read: (input) =>
    Effect.gen(function* () {
      const target = yield* findTab(ctx, input.page)
      const answered = yield* ctx
        .rpc(PageDefinition)
        .operate({...target, name: MEASURE_OPERATION, input: {widths: [...input.widths]}, reading: true})
        .pipe(
          Effect.mapError((error) => unreadable(input.page, error.message)),
          Effect.timeoutOption(input.deadline.ms),
        )
      if (Option.isNone(answered))
        return {value: [], complete: false, pending: pendingWidths(input.widths)} satisfies Answer<readonly Measured[]>
      const reading = MeasurementSchema.safeParse(answered.value)
      if (!reading.success) return yield* Effect.fail(unreadable(input.page, z.prettifyError(reading.error)))
      const measured = readMeasured(reading.data)
      if (measured === null)
        return yield* Effect.fail(unreadable(input.page, 'the page sent styles with no root element'))
      return {
        value: measured,
        complete: reading.data.missed.length === NOTHING_MISSED,
        pending: pendingWidths(reading.data.missed),
      } satisfies Answer<readonly Measured[]>
    }),
})

export const browserMeasurerLayer = (ctx: Pages): Layer.Layer<Measurer> => Layer.succeed(Measurer)(browserMeasurer(ctx))

export const readPageStamps = (
  ctx: Pages,
  input: {readonly page: PageRef; readonly deadline: Deadline},
): Effect.Effect<readonly PageStamp[], DesignError> =>
  Effect.gen(function* () {
    const target = yield* findTab(ctx, input.page)
    const answered = yield* ctx
      .rpc(PageDefinition)
      .operate({...target, name: STAMPS_OPERATION, input: {}, reading: true})
      .pipe(
        Effect.mapError((error) => unreadable(input.page, error.message)),
        Effect.timeoutOption(input.deadline.ms),
      )
    if (Option.isNone(answered)) return []
    const reading = StampingSchema.safeParse(answered.value)
    if (!reading.success) return yield* Effect.fail(unreadable(input.page, z.prettifyError(reading.error)))
    return reading.data.stamps
  })
