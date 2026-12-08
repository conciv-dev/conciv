import {Cron, Effect, Schedule} from 'effect'
import {unit} from '@internal/log/server'
import type {Retention} from '@conciv/types/config-types'

export function retentionToCron(retention: Retention): string {
  const halfMinutes = Math.max(1, Math.floor(retention.totalMinutes / 2))
  if (halfMinutes < 60) return `*/${halfMinutes} * * * *`
  const halfHours = Math.floor(halfMinutes / 60)
  if (halfHours >= 24) return '0 3 * * *'
  return `0 */${halfHours} * * *`
}

export function forkRetentionCleanup<A, E, R>(action: string, retention: Retention, cleanup: Effect.Effect<A, E, R>) {
  const cleanupUnit = cleanup.pipe(unit(action))
  return cleanupUnit.pipe(
    Effect.andThen(Effect.repeat(cleanupUnit, Schedule.cron(Cron.parseUnsafe(retentionToCron(retention))))),
    Effect.ignore,
    Effect.forkScoped,
  )
}
