import {Effect, Layer, ManagedRuntime} from 'effect'
import type {WideEvent} from 'evlog'
import {evlogLoggerLayer, type EvlogWrite} from '@internal/log'
import {contextUnitRuntime, makeUnitRuntime} from '@internal/log/server'
import * as Observability from '../../src/util/observability.js'
import type {EngineRuntime} from '../../src/engine/lib/logging.js'

export function linesRuntime(write: EvlogWrite = () => undefined): EngineRuntime {
  return contextUnitRuntime(Effect.runSync(Layer.build(evlogLoggerLayer({}, write)).pipe(Effect.scoped)))
}

export type UnitsRuntime = {
  readonly runtime: EngineRuntime
  readonly events: WideEvent[]
  readonly dispose: () => Promise<void>
}

export function unitsRuntime(): UnitsRuntime {
  const events: WideEvent[] = []
  const observability = Observability.layer(
    {},
    {level: 'info', redact: false, from: {level: 'config', redact: 'default'}, config: {level: 'info'}},
    undefined,
    (context) => events.push(context.event),
  )
  const managed = ManagedRuntime.make(observability)
  return {runtime: makeUnitRuntime(managed), events, dispose: managed.dispose}
}
