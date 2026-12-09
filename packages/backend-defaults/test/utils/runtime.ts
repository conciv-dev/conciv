import {Effect, Layer, ManagedRuntime, Queue} from 'effect'
import type {WideEvent} from 'evlog'
import {evlogLoggerLayer, plainLog, type EvlogWrite, type PlainLog} from '@internal/log'
import {contextUnitRuntime, LogSettings, makeUnitRuntime, stderrWrite} from '@internal/log/server'
import {effectiveLogs} from '@conciv/types/config-types'
import * as Observability from '../../src/util/observability.js'
import type {EngineRuntime} from '../../src/engine/lib/logging.js'

function testWrite(): EvlogWrite {
  return stderrWrite('conciv-test', () => ({level: 'error', redact: false}))
}

export function testLog(): PlainLog {
  return plainLog(testWrite())
}

export function testLogLayer(): Layer.Layer<never> {
  return evlogLoggerLayer({}, testWrite())
}

const UNITS_OFF = effectiveLogs({env: {level: 'off'}, project: {}, global: {}, config: {}})

export function linesRuntime(write: EvlogWrite = () => undefined): EngineRuntime {
  const lines = Layer.mergeAll(
    evlogLoggerLayer({}, write),
    LogSettings.layer(UNITS_OFF, {drain: () => undefined, service: 'conciv', environment: 'test'}),
  )
  return contextUnitRuntime(Effect.runSync(Layer.build(lines).pipe(Effect.scoped)))
}

export type UnitsRuntime = {
  readonly runtime: EngineRuntime
  readonly nextEvent: () => Promise<WideEvent>
  readonly dispose: () => Promise<void>
}

export function unitsRuntime(): UnitsRuntime {
  const drained = Effect.runSync(Queue.unbounded<WideEvent>())
  const observability = Observability.layer(
    {},
    {level: 'info', redact: false, from: {level: 'config', redact: 'default'}, config: {level: 'info'}},
    undefined,
    (context) => Queue.offerUnsafe(drained, context.event),
  )
  const managed = ManagedRuntime.make(observability)
  return {
    runtime: makeUnitRuntime(managed, () => undefined),
    nextEvent: () => Effect.runPromise(Queue.take(drained)),
    dispose: managed.dispose,
  }
}
