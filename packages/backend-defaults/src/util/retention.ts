import {Cron, Effect, Schedule} from 'effect'
import type {Retention} from '@conciv/types/config-types'

export function retentionToCron(retention: Retention): string {
  const halfMinutes = Math.max(1, Math.floor(retention.totalMinutes / 2))
  if (halfMinutes < 60) return `*/${halfMinutes} * * * *`
  const halfHours = Math.floor(halfMinutes / 60)
  if (halfHours >= 24) return '0 3 * * *'
  return `0 */${halfHours} * * *`
}

export function forkRetentionCleanup<A, E, R>(retention: Retention, cleanup: Effect.Effect<A, E, R>) {
  return cleanup.pipe(
    Effect.andThen(Effect.repeat(cleanup, Schedule.cron(Cron.parseUnsafe(retentionToCron(retention))))),
    Effect.ignore,
    Effect.forkScoped,
  )
}
