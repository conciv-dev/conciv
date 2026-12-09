import {observable, useContext, type Accessor} from 'solid-js'
import {WidgetLogContext} from '@conciv/frontend-plugin-api/host'
import {Cause, Effect, Fiber, Queue, Schema, Stream} from 'effect'
import {Log} from '@internal/log'
import type {ConcivClient} from '@conciv/client'

type EngineEvent = ReturnType<ConcivClient['event']['subscribe']> extends AsyncIterable<infer Event> ? Event : never

type SessionDeletedEvent = Extract<EngineEvent, {type: 'session.deleted'}>

const SessionEventsFailed = Schema.TaggedStruct('SessionEventsFailed', {cause: Schema.Unknown})

type EngineSessionsInput = {
  readonly client: ConcivClient
  readonly server: Accessor<string>
  readonly forget: (sessionId: string) => void
  readonly refreshSearch: () => void
}

function followServer(server: Accessor<string>): Stream.Stream<string> {
  return Stream.callback<string>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => observable(server).subscribe((apiBase) => Queue.offerUnsafe(queue, apiBase))),
      (watching) => Effect.sync(() => watching.unsubscribe()),
    ),
  )
}

function isSessionDeleted(event: EngineEvent): event is SessionDeletedEvent {
  return event.type === 'session.deleted'
}

const awaitEngineBound = Effect.fn('app.sessions.awaitEngineBound')(function* (server: Accessor<string>) {
  yield* followServer(server).pipe(
    Stream.filter((apiBase) => apiBase !== ''),
    Stream.runHead,
  )
})

const forgetDeletedSession = Effect.fn('app.sessions.forgetDeleted')(function* (
  sessionId: string,
  forget: (sessionId: string) => void,
) {
  yield* Effect.annotateCurrentSpan('sessionId', sessionId)
  yield* Effect.sync(() => forget(sessionId))
})

const subscriptionSignal = Effect.acquireRelease(
  Effect.sync(() => new AbortController()),
  (subscription) => Effect.sync(() => subscription.abort()),
)

const readDeletedSessions = Effect.fn('app.sessions.readDeleted')(
  function* (input: EngineSessionsInput) {
    const subscription = yield* subscriptionSignal
    yield* Stream.fromAsyncIterable(input.client.event.subscribe({signal: subscription.signal}), (cause) =>
      SessionEventsFailed.make({cause}),
    ).pipe(
      Stream.filter(isSessionDeleted),
      Stream.runForEach((event) => forgetDeletedSession(event.data.sessionID, input.forget)),
    )
  },
  Effect.scoped,
  Effect.catchCauseIf(
    (cause) => !Cause.hasInterruptsOnly(cause),
    (cause) => Log.error('[conciv] stopped reading session deletions', {cause}),
  ),
)

const readIndexChanges = Effect.fn('app.sessions.readIndexChanges')(
  function* (input: EngineSessionsInput) {
    const subscription = yield* subscriptionSignal
    const changes = yield* Effect.tryPromise({
      try: () => input.client.sessions.changes(undefined, {signal: subscription.signal}),
      catch: (cause) => SessionEventsFailed.make({cause}),
    })
    yield* Stream.fromAsyncIterable(changes, (cause) => SessionEventsFailed.make({cause})).pipe(
      Stream.map((change) => change.version),
      Stream.changes,
      Stream.drop(1),
      Stream.runForEach(() => Effect.sync(input.refreshSearch)),
    )
  },
  Effect.scoped,
  Effect.catchCauseIf(
    (cause) => !Cause.hasInterruptsOnly(cause),
    (cause) => Log.error('[conciv] stopped following the session search index', {cause}),
  ),
)

const followSessions = Effect.fn('app.sessions.follow')(function* (input: EngineSessionsInput) {
  yield* awaitEngineBound(input.server)
  yield* Effect.all([readDeletedSessions(input), readIndexChanges(input)], {concurrency: 'unbounded', discard: true})
})

export function followEngineSessions(input: EngineSessionsInput): () => void {
  const reader = Effect.runFork(followSessions(input).pipe(Effect.provide(useContext(WidgetLogContext).layer)))

  return () => {
    Effect.runFork(Fiber.interrupt(reader))
  }
}
