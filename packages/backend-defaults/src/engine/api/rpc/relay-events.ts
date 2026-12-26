import {Effect, Stream} from 'effect'
import {aborted} from '../../lib/aborted.js'

export function relayEvents<A, E, R>(events: Stream.Stream<A, E, R>, signal: AbortSignal | undefined) {
  return Stream.toAsyncIterableEffect(signal ? Stream.interruptWhen(events, aborted(signal)) : events).pipe(
    Effect.map(iterator),
  )
}

async function* iterator<A>(events: AsyncIterable<A>) {
  yield* events
}
