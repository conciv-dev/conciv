import {Effect, Queue, Stream} from 'effect'
import {Plugin, type Rpc} from '@conciv/backend-plugin-api/effect'
import {isSessionId} from '@conciv/types/chat-types'
import type {Context} from '@conciv/backend-plugin-api/effect/plugin'
import {
  currentScope,
  readOverview,
  readRows,
  readRuns,
  readSeries,
  readSession,
  readSessionRow,
  readSessions,
  type SessionId,
} from './procedures.js'
import {Insights} from './rpc.js'
import {makeViews} from './views.js'

type Change = Rpc.EventInput<typeof Insights>

function reportUndelivered(error: unknown) {
  return Effect.logError('[insights] an insights event was not delivered', error)
}

function readSessionChange(ctx: Context, sessionId: SessionId): Effect.Effect<readonly Change[]> {
  return ctx.session.get({sessionId}).pipe(
    Effect.orDie,
    Effect.flatMap((session) => readSessionRow(ctx, session)),
    Effect.map((row): readonly Change[] => [['rowChanged', {table: 'sessions', upsert: row}]]),
  )
}

function readRowChange(ctx: Context, type: string, sessionId: SessionId): Effect.Effect<readonly Change[]> {
  if (type === 'session.deleted') return Effect.succeed([['rowChanged', {table: 'sessions', delete: sessionId}]])
  if (!type.startsWith('session.execution.')) return readSessionChange(ctx, sessionId)
  const runChange = ctx.session.runs.list({sessionId, limit: 1}).pipe(
    Effect.orDie,
    Effect.map((page) => page.runs.slice(0, 1).map((run): Change => ['rowChanged', {table: 'runs', upsert: run}])),
  )
  return Effect.map(Effect.all([runChange, readSessionChange(ctx, sessionId)]), ([runs, sessions]) => [
    ...runs,
    ...sessions,
  ])
}

export default Plugin.define({
  id: 'insights',
  effect: (ctx) =>
    Effect.gen(function* () {
      const outbox = yield* Queue.unbounded<Change>()
      const views = yield* makeViews(ctx, (results) => Queue.offer(outbox, ['results', results]))
      const registration = yield* ctx.rpc
        .register(Insights, {
          overview: (input) => Effect.flatMap(currentScope(input.range), (scope) => readOverview(ctx, scope)),
          series: (input) =>
            Effect.flatMap(currentScope(input.scope.range), (scope) => readSeries(ctx, scope, input.chart)),
          rows: (input, call) =>
            Effect.flatMap(currentScope(input.scope.range), (scope) => readRows(ctx, scope, input)).pipe(
              Effect.catch((error) => Effect.fail(call.error('invalid-where', error.message))),
            ),
          runs: (input) => Effect.flatMap(currentScope(input.scope.range), (scope) => readRuns(ctx, scope, input)),
          sessions: (input) => readSessions(ctx, input),
          session: (input) => (isSessionId(input.id) ? readSession(ctx, input.id) : Effect.succeed(null)),
          watch: (input) => views.watch(input.view),
          unwatch: (input) => Effect.map(views.unwatch(input.key), (watched) => ({watched})),
        })
        .pipe(Effect.orDie)
      yield* Stream.fromQueue(outbox).pipe(
        Stream.runForEach((change) =>
          registration.events
            .emit(...change)
            .pipe(Effect.catch(reportUndelivered), Effect.catchDefect(reportUndelivered)),
        ),
        Effect.forkScoped({startImmediately: true}),
      )
      yield* ctx.logs.tail.pipe(
        Stream.filter((event) => event.level === 'error' || event.level === 'fatal'),
        Stream.runForEach(() => views.changed),
        Effect.forkScoped({startImmediately: true}),
      )
      yield* ctx.event
        .subscribe({
          types: [
            'session.execution.started',
            'session.execution.succeeded',
            'session.execution.failed',
            'session.execution.interrupted',
            'session.created',
            'session.renamed',
            'session.archived',
            'session.unarchived',
            'session.deleted',
          ],
        })
        .pipe(
          Stream.runForEach((event) =>
            Effect.gen(function* () {
              if (event.type.startsWith('session.execution.')) yield* views.changed
              const changes = yield* readRowChange(ctx, event.type, event.data.sessionID)
              yield* Queue.offerAll(outbox, changes)
            }).pipe(Effect.catchCause((cause) => Effect.logError('[insights] reading a changed row failed', cause))),
          ),
          Effect.catchCause((cause) => Effect.logError('[insights] the row change stream ended', cause)),
          Effect.forkScoped({startImmediately: true}),
        )
    }),
})
