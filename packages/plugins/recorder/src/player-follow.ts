import {Effect, Ref, Schedule, Stream} from 'effect'
import type {EvlogError} from 'evlog'
import type {RrwebEvent} from './rpc.js'
import {Log} from '@conciv/frontend-plugin-api'

export type ReplaySource = {readonly events: RrwebEvent[]; readonly cursor: number}

const FOLLOW_BACKOFF = Schedule.min([Schedule.exponential('1 second'), Schedule.spaced('30 seconds')])

export function followRecording(options: {
  readonly cursor: number
  readonly cues: Stream.Stream<unknown, EvlogError>
  readonly readSince: (cursor: number) => Effect.Effect<ReplaySource, EvlogError>
}): Stream.Stream<ReplaySource> {
  return Stream.unwrap(
    Effect.map(Ref.make(options.cursor), (cursor) =>
      options.cues.pipe(
        Stream.mapEffect(() => Effect.flatMap(Ref.get(cursor), options.readSince)),
        Stream.tap((fresh) => Ref.set(cursor, fresh.cursor)),
        Stream.tapError((error) => Log.warn('recorder: the replay stopped following new events', {cause: error})),
        Stream.retry(FOLLOW_BACKOFF),
        Stream.catchCause(() => Stream.empty),
      ),
    ),
  )
}
