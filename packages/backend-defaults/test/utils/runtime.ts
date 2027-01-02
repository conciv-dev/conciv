import type {WideEvent} from 'evlog'
import {type EvlogWrite} from '@internal/log'
import {evlogLoggerLayer} from '@internal/log/effect'
import {effectiveLogs} from '@conciv/types/config-types'
import {Effect, Layer, ManagedRuntime, Queue} from 'effect'
import * as Observability from '../../src/util/observability.js'
import type {EngineRuntime} from '../../src/engine/lib/logging.js'
import {contextUnitRuntime, LogSettings, makeUnitRuntime} from '@internal/log/server'

const UNITS_OFF = effectiveLogs({env: {level: 'off'}, project: {}, global: {}, config: {}})

export function linesContext(write: EvlogWrite = () => undefined) {
  const lines = Layer.mergeAll(
    evlogLoggerLayer({}, write),
    LogSettings.layer(UNITS_OFF, {drain: () => undefined, service: 'conciv', environment: 'test'}),
  )
  return Effect.runSync(Layer.build(lines).pipe(Effect.scoped))
}

export function linesRuntime(write: EvlogWrite = () => undefined): EngineRuntime {
  return contextUnitRuntime(linesContext(write))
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
    runtime: makeUnitRuntime(managed),
    nextEvent: () => Effect.runPromise(Queue.take(drained)),
    dispose: managed.dispose,
  }
}
