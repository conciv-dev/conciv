import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect} from 'effect'
import {designErrors} from '../errors/errors.js'
import type {CssomNode, DomNode, Measured} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import type {Tree, Unserved} from '../model/tree.js'
import type {Measurement, WholeReading} from '../page/measurement.js'
import {wholeIntervals} from '../page/reply.js'
import type {Reading} from '../services/measurer.js'
import type {PageRef} from '../tools/schemas.js'

const NOTHING_UNSERVED = 0

const NO_PROBES = 0

const NONE = 0

const SAID_EXAMPLES = 5

const ROOTLESS = 'the page sent styles with no root element'

export const unreadable = (page: PageRef, detail: string) => designErrors.PAGE_GONE({page: `${page.route}: ${detail}`})

const pendingWidths = (widths: readonly number[]): readonly Ref[] =>
  widths.map((width) => ({model: 'dom', key: `width:${width}`}))

export const nothingRead = (input: {
  readonly widths: readonly number[]
  readonly instead: number | null
  readonly reason: string
}): Reading => ({
  value: [],
  complete: false,
  pending: pendingWidths(input.widths),
  unserved: input.widths.map((width) => ({width, instead: input.instead, reason: input.reason})),
  probes: NO_PROBES,
  said: null,
})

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

const readMeasured = (readings: readonly WholeReading[]): readonly Measured[] | null => {
  const measured = readings.map((one): Measured | null => {
    const cssom = readCssomTree(one.cssom, one.dom.key)
    return cssom === null
      ? null
      : {
          width: one.width,
          interval: one.interval,
          taken: one.taken.how,
          dom: readDomTree(one.dom),
          cssom,
          stamps: one.stamps,
        }
  })
  return measured.includes(null) ? null : measured.filter((one) => one !== null)
}

export const sayUnserved = (input: {
  readonly route: string
  readonly unserved: readonly Unserved[]
}): Effect.Effect<void> => {
  const shown = input.unserved.slice(NONE, SAID_EXAMPLES)
  return input.unserved.length === NOTHING_UNSERVED
    ? Effect.void
    : Log.warn('design could not read the page at every width it asked for', {
        route: input.route,
        unserved: input.unserved.length,
        widths: shown.map((one) => one.width),
        reasons: shown.map((one) => one.reason),
        instead: shown.map((one) => one.instead),
      })
}

const sayUnsettled = (input: {readonly route: string; readonly said: Measurement}): Effect.Effect<void> => {
  const moving = input.said.measured.flatMap((one) =>
    one.taken.how === 'mirrored' && one.taken.limits.unsettled !== null
      ? [{width: one.width, reason: one.taken.limits.unsettled}]
      : [],
  )
  const shown = moving.slice(NONE, SAID_EXAMPLES)
  return moving.length === NONE
    ? Effect.void
    : Log.warn('design read the page at a width it was still changing at, so that reading may not hold', {
        route: input.route,
        unsettled: moving.length,
        widths: shown.map((one) => one.width),
        reasons: shown.map((one) => one.reason),
      })
}

export const readingOfSaid = (input: {readonly page: PageRef; readonly said: Measurement}) =>
  Effect.gen(function* grow() {
    const whole = wholeIntervals(input.said.measured)
    if (whole.read === 'unstated') return yield* Effect.fail(unreadable(input.page, whole.detail))
    const measured = readMeasured(whole.readings)
    if (measured === null) return yield* Effect.fail(unreadable(input.page, ROOTLESS))
    yield* sayUnserved({route: input.page.route, unserved: input.said.unserved})
    yield* sayUnsettled({route: input.page.route, said: input.said})
    return {
      value: measured,
      complete: input.said.unserved.length === NOTHING_UNSERVED,
      pending: [],
      unserved: input.said.unserved,
      probes: input.said.probes,
    } satisfies Omit<Reading, 'said'>
  })
