import {isEqual} from 'es-toolkit'
import {Context, Effect, Layer, Logger, LogLevel as Severity, Stream, SubscriptionRef} from 'effect'
import type {EffectiveLogs, LogLevel} from '@conciv/types/config-types'

export interface Interface {
  readonly get: Effect.Effect<EffectiveLogs>
  readonly set: (logs: EffectiveLogs) => Effect.Effect<void>
  readonly changes: Stream.Stream<EffectiveLogs>
  readonly enabled: (severity: Severity.LogLevel) => boolean
  readonly redacting: () => boolean
}

export const Service = Context.Service<Interface>('@conciv/LogLevel')

const minimums = {
  off: 'None',
  error: 'Error',
  warn: 'Warn',
  info: 'Info',
  debug: 'Debug',
  trace: 'Trace',
} as const satisfies Record<LogLevel, Severity.LogLevel>

export function layer(initial: EffectiveLogs) {
  return Layer.effect(
    Service,
    Effect.gen(function* () {
      const ref = yield* SubscriptionRef.make(initial)
      return Service.of({
        get: SubscriptionRef.get(ref),
        set: (logs) => SubscriptionRef.set(ref, logs),
        changes: SubscriptionRef.changes(ref).pipe(Stream.changesWith(isEqual)),
        enabled: (severity) =>
          Severity.isGreaterThanOrEqualTo(severity, minimums[SubscriptionRef.getUnsafe(ref).level]),
        redacting: () => SubscriptionRef.getUnsafe(ref).redact,
      })
    }),
  )
}

export type Enabled = Interface['enabled']

export function gate<Message, Output>(enabled: Enabled, logger: Logger.Logger<Message, Output>) {
  return Logger.make<Message, void>((options) => {
    if (enabled(options.logLevel)) logger.log(options)
  })
}
