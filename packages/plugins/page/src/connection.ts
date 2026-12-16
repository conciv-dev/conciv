export * as PageConnection from './connection.js'
import {
  Array as Arr,
  Cause,
  Deferred,
  Duration,
  Effect,
  Exit,
  Option,
  RcMap,
  Ref,
  Request,
  RequestResolver,
  Schedule,
  Scope,
  Semaphore,
} from 'effect'
import {z} from 'zod'
import type {Context} from '@conciv/backend-plugin-api/effect/plugin'
import type {RpcRegistration} from '@conciv/backend-plugin-api/effect/rpc'
import * as Tool from '@conciv/protocol/schema/tool'
import type {BrowserTabId, SessionId} from '@conciv/types/chat-types'
import {PAGE_QUEUE_REFUSED, PAGE_QUEUE_STOPPED, PAGE_QUEUE_SYNC_MS} from './page-types.js'
import {
  PageRaisedErrorSchema,
  type PageQueueHandle,
  type PageQueueResult,
  Definition,
  type Action,
  type Command,
  type Outcome,
  type Result,
  type Work,
  PageCaptureBundleSchema,
  type PageCaptureBundle,
  type SessionCaptures,
} from '@conciv/protocol/page'
import {PageChangeEntrySchema, type PageChangeEntry, queueNotice} from './page-helpers.js'
import {ACCESS, disconnectedBeforeDispatch, reconcilePagePermissions} from './machine.js'
import {PageQueue} from './queue.js'
import type {GrabStore} from './grabs.js'
import type {Symbolicator} from './symbolicate.js'
import {SESSION_NOT_FOUND_CODE, pageErrors} from './errors/errors.js'
import {EvlogError} from 'evlog'
import type {StorageEntry} from '@conciv/backend-plugin-api/effect'
import {Log} from '@conciv/backend-plugin-api/effect'

const TAB_RETURN_MS = 5000

const TAB_RETURN_POLL = Schedule.max([Schedule.exponential(Duration.millis(50), 1.5), Schedule.recurs(16)])

const Windows = z.object({
  pageReplyTimeoutMs: z.number().int().positive().default(5000),
  queuedActionTimeoutMs: z.number().int().positive().default(7000),
  permissionSyncTimeoutMs: z.number().int().positive().default(10_000),
})

const TRANSPORT_CODES = ['disconnected', 'timeout']

const PAGE_CODE = /^\[page\.([\w-]+)\]/u

const Coded = z.object({code: z.string()})

type PageError = Tool.Error | EvlogError

const PageCall = Request.TaggedClass('PageCall')<
  {
    readonly sessionId: SessionId
    readonly tabId: BrowserTabId
    readonly requestId: string
    readonly command: Command
  },
  Result,
  PageError
>

type PageCall = InstanceType<typeof PageCall>

type Target = {readonly sessionId: SessionId; readonly tabId: BrowserTabId}

type Holding = {readonly connectionId: string | undefined; readonly sessionIds: readonly SessionId[]}

type Change = {readonly before: Holding | undefined; readonly after: Holding | undefined}

export type Call = {
  readonly sessionId: SessionId
  readonly tabId: BrowserTabId
  readonly action: Work
  readonly reading: boolean
  readonly agentId: string
  readonly toolCallId?: string
  readonly timeoutMs?: number
}

export type Connection = Effect.Success<ReturnType<typeof make>>

function goneAfterDispatch(error: PageError): boolean {
  return !Tool.isToolError(error) && error.code === pageErrors.TAB_GONE_AFTER_DISPATCH.code
}

export function toolFailure(error: PageError): Tool.Error {
  if (Tool.isToolError(error)) return error
  return goneAfterDispatch(error) ? disconnectedAfterDispatch() : disconnectedBeforeDispatch()
}

function readPageCode(error: Tool.Error): string {
  return PAGE_CODE.exec(error.message)?.[1] ?? Coded.safeParse(error.metadata).data?.code ?? 'failed'
}

function refused(error: Tool.Error): PageQueue.RequestSettlement {
  const message = `the page refused the queue, so this action did not run: ${error.message}`
  return {ok: false, error: Tool.toolError({message, error: {code: PAGE_QUEUE_REFUSED, message}})}
}

function stopped(): PageQueue.RequestSettlement {
  const message = 'the queue stopped before this action ran'
  return {ok: false, error: Tool.toolError({message, error: {code: PAGE_QUEUE_STOPPED, message}})}
}

function settlement(exit: Exit.Exit<Result, PageError>): PageQueue.RequestSettlement {
  if (Exit.isSuccess(exit)) return {ok: true, result: exit.value}
  const failure = Cause.findErrorOption(exit.cause)
  if (Option.isNone(failure))
    return {ok: false, error: Tool.toolError({message: `The queued action ended: ${Cause.pretty(exit.cause)}`})}
  const error = failure.value
  if (Tool.isToolError(error)) return {ok: false, error}
  return goneAfterDispatch(error)
    ? {ok: false, error: disconnectedAfterDispatch(), tabClosed: true}
    : {ok: false, error: disconnectedBeforeDispatch()}
}

function callTimeout(action: Work, pageReplyTimeoutMs: number): number {
  if ((action.type === 'wait' || action.type === 'hmr') && action.timeout !== undefined) return action.timeout + 1000
  return pageReplyTimeoutMs
}

function failedOutcome(outcome: Extract<Outcome, {readonly type: 'failure'}>): Tool.Error {
  return Tool.toolError({
    message: `[page.${outcome.code}] ${outcome.message}`,
    metadata: {code: outcome.code, message: outcome.message},
    ...(outcome.raised ? {error: outcome.raised} : {}),
  })
}

function workName(action: Work): string {
  return action.type === 'operation' ? action.name : action.type
}

function disconnectedAfterDispatch() {
  return Tool.toolError({
    message:
      '[page.disconnected] The page connection closed; the action may already have run. Call browser_tabs.list once the page is open again and inspect it with page.snapshot({}). Do not repeat clicks, fills or evaluations until their outcome is known.',
  })
}

function dispatchFailed(action: Work, error: unknown) {
  const message = `[page.not_dispatched] Could not dispatch page.${workName(action)}; it did not run. Check that the page is open and call browser_tabs.list before deciding whether to retry.`
  return Tool.toolError({message, metadata: {code: 'not_dispatched', message}, error})
}

function timedOut(action: Work, timeoutMs: number) {
  const message = `[page.timeout] page.${workName(action)} did not finish within ${timeoutMs / 1000} seconds; its outcome is unknown. Call browser_tabs.list and inspect the page before you repeat a changing action.`
  return Tool.toolError({message, metadata: {code: 'timeout', message}})
}

function sessionNotFound(error: unknown): boolean {
  return EvlogError.isEvlogError(error) && error.code === SESSION_NOT_FOUND_CODE
}

function queueJobNotice(jobID: string, result: PageQueueResult) {
  return {
    description: `Queued page actions ${result.status}`,
    text: queueNotice(result),
    metadata: {source: 'page-queue', jobID, queueId: result.queueId, state: result.status},
  }
}

function queueJobId(queueId: string) {
  return `pq_${queueId}`
}

const withLane = <K, A, E>(lanes: RcMap.RcMap<K, Semaphore.Semaphore>, key: K, effect: Effect.Effect<A, E>) =>
  RcMap.get(lanes, key).pipe(
    Effect.flatMap((lane) => lane.withPermit(effect)),
    Effect.scoped,
  )

export const make = Effect.fn('PageConnection.make')(function* (
  ctx: Pick<
    Context,
    'agent' | 'rpc' | 'session' | 'browserTabs' | 'job' | 'location' | 'event' | 'storage' | 'options'
  >,
  symbolicator: Symbolicator,
  grabs: GrabStore,
) {
  const {pageReplyTimeoutMs, queuedActionTimeoutMs, permissionSyncTimeoutMs} = Windows.parse(ctx.options)
  yield* ctx.agent.transform((editor) =>
    editor
      .list()
      .forEach((agent) => agent.permissions.push(...ACCESS.map((rule) => ({...rule, effect: 'deny' as const})))),
  )
  const work = yield* Scope.make()
  yield* Effect.addFinalizer((exit) => Scope.close(work, exit))
  const records = fromStorage(ctx.storage)
  const calls = yield* RcMap.make({
    lookup: (_call: PageCall) => Effect.all({reply: Deferred.make<Outcome>(), gone: Deferred.make<void>()}),
  }).pipe(Scope.provide(work))
  const lanes = yield* RcMap.make({lookup: (_tabId: BrowserTabId) => Semaphore.make(1)}).pipe(Scope.provide(work))
  const grants = yield* RcMap.make({lookup: (_sessionId: SessionId) => Semaphore.make(1)}).pipe(Scope.provide(work))
  const holdings = yield* Ref.make<ReadonlyMap<BrowserTabId, Holding>>(new Map())

  const syncPermissions = (sessionId: SessionId, allow?: boolean) =>
    withLane(
      grants,
      sessionId,
      Effect.gen(function* () {
        const open = allow ?? (yield* ctx.browserTabs.list(sessionId)).tabs.length > 0
        const session = yield* ctx.session.get({sessionId})
        const permissions = reconcilePagePermissions(session.permissions, open)
        if (permissions) yield* ctx.session.update({sessionId, permissions})
        yield* registration.events.emit('permissions.synced', {sessionId, allow: open})
      }),
    ).pipe(
      Effect.timeoutOption(Duration.millis(permissionSyncTimeoutMs)),
      Effect.flatMap(
        Option.match({
          onNone: () => Log.warn('the page permission sync timed out', {sessionId}),
          onSome: () => Effect.void,
        }),
      ),
      Effect.catchIf(sessionNotFound, () => Effect.void),
      Effect.catchCause((cause) => Log.warn('the page permission sync failed', {sessionId, cause})),
    )

  const emitCancel = (tabId: BrowserTabId, requestId: string) =>
    registration.events
      .emit('control', {type: 'cancel', tabId, requestId})
      .pipe(Effect.catchCause((cause) => Log.warn('Cancelling a page request failed', {cause})))

  const pendingCall = (requestId: string) =>
    RcMap.keys(calls).pipe(Effect.map((keys) => Arr.findFirst(keys, (call) => call.requestId === requestId)))

  const ownedBy = (call: PageCall, owner: {readonly tabId: BrowserTabId}) => call.tabId === owner.tabId

  const ended = (gone: (call: PageCall) => boolean) =>
    RcMap.keys(calls).pipe(
      Effect.flatMap((keys) =>
        Effect.forEach(
          Arr.filter(keys, gone),
          (call) =>
            RcMap.getOption(calls, call).pipe(
              Effect.flatMap(
                Option.match({
                  onNone: () => Effect.void,
                  onSome: (pending) => Deferred.succeed(pending.gone, undefined),
                }),
              ),
              Effect.scoped,
            ),
          {discard: true},
        ),
      ),
    )

  const exchange = (call: PageCall): Effect.Effect<Result, PageError> =>
    Effect.gen(function* () {
      const pending = yield* RcMap.get(calls, call)
      const open = yield* ctx.browserTabs.byId(call.tabId).pipe(
        Effect.as(true),
        Effect.catch(() => Effect.succeed(false)),
      )
      if (!open || (yield* Deferred.isDone(pending.gone)))
        return yield* Effect.fail(pageErrors.TAB_GONE_BEFORE_DISPATCH())
      if (yield* Deferred.isDone(pending.reply)) return yield* Effect.interrupt
      yield* registration.events
        .emit('control', {type: 'command', tabId: call.tabId, requestId: call.requestId})
        .pipe(Effect.mapError((error) => dispatchFailed(call.command.action, error)))
      const outcome = yield* Effect.raceFirst(
        Deferred.await(pending.reply),
        Deferred.await(pending.gone).pipe(Effect.andThen(Effect.fail(pageErrors.TAB_GONE_AFTER_DISPATCH()))),
      ).pipe(
        Effect.timeoutOrElse({
          duration: Duration.millis(call.command.timeoutMs),
          orElse: () =>
            emitCancel(call.tabId, call.requestId).pipe(
              Effect.andThen(Effect.fail(timedOut(call.command.action, call.command.timeoutMs))),
            ),
        }),
      )
      if (outcome.type === 'failure') return yield* Effect.fail(failedOutcome(outcome))
      return outcome.result
    }).pipe(Effect.scoped)

  const resolver = RequestResolver.make<PageCall>((entries) =>
    Effect.forEach(entries, (entry) => Request.completeEffect(entry, exchange(entry.request)), {
      concurrency: 'unbounded',
      discard: true,
    }),
  )

  const cancelled = (requestId: string) =>
    Effect.gen(function* () {
      const pending = yield* pendingCall(requestId)
      if (Option.isNone(pending)) return
      const entry = yield* RcMap.getOption(calls, pending.value)
      yield* emitCancel(pending.value.tabId, requestId)
      if (Option.isSome(entry)) yield* Deferred.interrupt(entry.value.reply)
    }).pipe(Effect.scoped)

  const deliver = (target: Target, command: Command) => {
    const requestId = crypto.randomUUID()
    return Effect.request(new PageCall({...target, requestId, command}), resolver).pipe(
      Effect.onInterrupt(() => cancelled(requestId)),
    )
  }

  const listed = (target: Target) =>
    ctx.browserTabs.byId(target.tabId).pipe(
      Effect.as(target),
      Effect.mapError(() => pageErrors.TAB_GONE_BEFORE_DISPATCH()),
    )

  const servingAgain = (target: Target, remainingMs: number) =>
    listed(target).pipe(
      Effect.retry({schedule: TAB_RETURN_POLL}),
      Effect.timeoutOption(Duration.millis(remainingMs)),
      Effect.map(Option.getOrUndefined),
      Effect.catch(() => Effect.succeed(undefined)),
    )

  const serialized = <A, E>(tabId: BrowserTabId, effect: Effect.Effect<A, E>) => withLane(lanes, tabId, effect)

  const resent = (call: Call, command: Command, deadline: number, first: PageError) =>
    Effect.gen(function* () {
      const remaining = Math.max(Math.min(TAB_RETURN_MS, deadline - Date.now()), 0)
      const returned = yield* servingAgain({sessionId: call.sessionId, tabId: call.tabId}, remaining)
      if (!returned) return yield* Effect.fail(first)
      return yield* deliver(returned, {...command, timeoutMs: Math.max(deadline - Date.now(), 1)})
    })

  const run = (call: Call): Effect.Effect<Result, PageError> =>
    Effect.gen(function* () {
      const target = {sessionId: call.sessionId, tabId: call.tabId}
      const command: Command = {
        action: call.action,
        agentId: call.agentId,
        timeoutMs: call.timeoutMs ?? callTimeout(call.action, pageReplyTimeoutMs),
        ...(call.toolCallId === undefined ? {} : {toolCallId: call.toolCallId}),
      }
      const deadline = Date.now() + command.timeoutMs
      const sent = deliver(target, command)
      if (!call.reading) return yield* serialized(call.tabId, sent)
      return yield* sent.pipe(Effect.catchIf(goneAfterDispatch, (gone) => resent(call, command, deadline, gone)))
    })

  const playQueue = Effect.fn('PageConnection.playQueue')(function* (
    sessionId: SessionId,
    play: {
      readonly tabId: BrowserTabId
      readonly action: Action
      readonly agentId: string
      readonly toolCallId: string
      readonly queueId: string
      readonly actions: readonly Action[]
    },
  ) {
    const target = {sessionId, tabId: play.tabId}
    const of = play.actions.length
    const played = yield* Effect.forEach(play.actions, (action) =>
      Deferred.make<PageQueue.RequestSettlement>().pipe(Effect.map((reply) => ({action, reply}))),
    )
    const settleAll = (landed: PageQueue.RequestSettlement) =>
      Effect.forEach(played, ({reply}) => Deferred.succeed(reply, landed), {discard: true})
    const playing: Effect.Effect<void> = Effect.gen(function* () {
      const send = (action: Action, index: number, timeoutMs: number) =>
        deliver(target, {
          action,
          agentId: play.agentId,
          toolCallId: play.toolCallId,
          timeoutMs,
          queued: {id: play.queueId, index, of},
        }).pipe(Effect.exit, Effect.map(settlement))
      const acceptance = yield* send(play.action, -1, pageReplyTimeoutMs)
      yield* Effect.forEach(
        played,
        ({action, reply}, index) =>
          (acceptance.ok
            ? send(action, index, queuedActionTimeoutMs).pipe(
                Effect.onInterrupt(() =>
                  Deferred.succeed(reply, {ok: false, error: disconnectedAfterDispatch(), tabClosed: true}),
                ),
              )
            : Effect.succeed(refused(acceptance.error))
          ).pipe(Effect.flatMap((landed) => Deferred.succeed(reply, landed))),
        {discard: true},
      )
    })
    yield* Effect.forkIn(
      serialized(play.tabId, playing).pipe(
        Effect.onExit((exit) => (Exit.isSuccess(exit) ? Effect.void : settleAll(stopped()))),
      ),
      work,
    )
    return played.map(({reply}) => reply)
  })

  const queues: PageQueue.Queues = yield* PageQueue.makeQueues({
    play: playQueue,
    journal: (sessionId, change) => records.append(sessionId, change),
  }).pipe(Scope.provide(work))

  const runQueue = Effect.fn('PageConnection.runQueue')(function* (
    sessionId: SessionId,
    given: PageQueue.QueueStart,
    mode: 'block' | 'background',
  ) {
    const started = yield* queues.start(sessionId, given)
    const id = queueJobId(started.queueId)
    yield* Deferred.await(started.done).pipe(
      Effect.flatMap((result) =>
        registration.events.emit('queue.finished', {
          sessionId,
          queueId: started.queueId,
          toolCallId: given.toolCallId,
          result,
        }),
      ),
      Effect.catchCause((cause) => Log.warn('announcing a page queue failed', {queueId: started.queueId, cause})),
      Effect.forkIn(work),
    )
    return yield* Effect.uninterruptibleMask((restore) =>
      Effect.gen(function* () {
        yield* ctx.job.start({
          id,
          type: 'page-queue',
          title: 'Queued page actions',
          metadata: {toolCallId: given.toolCallId, origin: given.origin},
          recovery: {
            kind: 'page-queue',
            sessionID: sessionId,
            queueId: started.queueId,
            caller: {
              origin: given.origin,
              client: given.client,
              clientSession: given.clientSession,
              browserTabId: given.browserTabId,
            },
          },
          run: Deferred.await(started.done).pipe(Effect.map(queueNotice)),
        })
        if (mode === 'block') {
          const blocked = yield* restore(
            ctx.job.block({id, sessionID: sessionId}).pipe(Effect.timeoutOption(Duration.millis(PAGE_QUEUE_SYNC_MS))),
          ).pipe(Effect.onInterrupt(() => ctx.job.cancel(id)))
          if (Option.isSome(blocked) && blocked.value?.type === 'finished') return yield* Deferred.await(started.done)
        }
        const job = yield* ctx.job.background(id)
        if (!job?.notificationID) return yield* Effect.interrupt
        yield* ctx.job
          .deliver({
            id,
            sessionID: sessionId,
            notice: () => Deferred.await(started.done).pipe(Effect.map((result) => queueJobNotice(id, result))),
          })
          .pipe(Effect.forkIn(work))
        if (mode === 'background') {
          const handle: PageQueueHandle = {queueId: started.queueId, actions: started.actions}
          return handle
        }
        return yield* queues.wait(sessionId, started.queueId, 0)
      }),
    )
  })

  const registration: RpcRegistration<typeof Definition> = yield* ctx.rpc
    .register(Definition, {
      command: (input, call) =>
        pendingCall(input.requestId).pipe(
          Effect.flatMap((pending) =>
            Option.isSome(pending) && ownedBy(pending.value, input)
              ? Effect.succeed(pending.value.command)
              : Effect.fail(call.error('unavailable', 'Page request is no longer available.', {})),
          ),
        ),
      result: (input, call) =>
        Effect.gen(function* () {
          if (input.outcome.type === 'failure' && TRANSPORT_CODES.includes(input.outcome.code))
            return yield* Effect.fail(
              call.error('unavailable', `The page cannot report ${input.outcome.code}; only the engine does.`, {}),
            )
          const pending = yield* pendingCall(input.requestId)
          if (Option.isNone(pending) || !ownedBy(pending.value, input)) return
          const entry = yield* RcMap.getOption(calls, pending.value)
          if (Option.isSome(entry)) yield* Deferred.succeed(entry.value.reply, input.outcome)
        }).pipe(Effect.scoped),
      operate: (input, call) =>
        run({
          sessionId: input.sessionId,
          tabId: input.tabId,
          action: {type: 'operation', name: input.name, input: input.input},
          reading: input.reading,
          agentId: 'engine',
        }).pipe(
          Effect.map((result) => result.value),
          Effect.mapError((error) => {
            if (!Tool.isToolError(error))
              return call.error('tab_gone', toolFailure(error).message, {dispatched: goneAfterDispatch(error)})
            const raised = PageRaisedErrorSchema.safeParse(error.error)
            return call.error('failed', error.message, {
              code: readPageCode(error),
              ...(raised.success ? {raised: raised.data} : {}),
            })
          }),
        ),
      'hmr.wait': (input, call) =>
        run({
          sessionId: input.sessionId,
          tabId: input.tabId,
          action: {type: 'hmr', timeout: input.timeout},
          reading: true,
          agentId: 'engine',
        }).pipe(
          Effect.flatMap((result) =>
            Effect.try({
              try: () => Definition.methods['hmr.wait'].output.parse(result.value),
              catch: (error) => Tool.toolError({message: `The page answered hmr.wait badly: ${String(error)}`}),
            }),
          ),
          Effect.mapError((error) => call.error('unavailable', toolFailure(error).message, {})),
        ),
      'captures.list': (input) => records.captures(input.sessionId),
      'grabs.save': (input, call) =>
        grabs.save(input.grab).pipe(
          Effect.map((id) => ({id})),
          Effect.catch((error) =>
            Log.warn('Saving a grabbed element failed', {cause: error}).pipe(
              Effect.andThen(Effect.fail(call.error('unavailable', 'The grabbed element could not be saved.', {}))),
            ),
          ),
        ),
      'grabs.get': (input) => grabs.get(input.id),
      symbolicate: (input) => symbolicator.frames(input.frames),
      'queue.wait': (input, call) =>
        queues
          .wait(input.sessionId, input.queueId, input.waitMs)
          .pipe(Effect.mapError((error) => call.error('unavailable', error.message, {}))),
    })
    .pipe(Effect.orDie)

  const deleted = (sessionId: SessionId) =>
    Effect.gen(function* () {
      yield* RcMap.invalidate(grants, sessionId)
      yield* queues.cancelSession(sessionId)
      const owned = Arr.filter(yield* RcMap.keys(calls), (call) => call.sessionId === sessionId)
      yield* Effect.forEach(owned, ({tabId, requestId}) => emitCancel(tabId, requestId), {discard: true})
      yield* ended((call) => call.sessionId === sessionId)
      yield* records.forget(sessionId)
    })

  const hold = (tabId: BrowserTabId, held: (before: Holding | undefined) => Holding | undefined) =>
    Ref.modify(holdings, (known): [Change, ReadonlyMap<BrowserTabId, Holding>] => {
      const before = known.get(tabId)
      const after = held(before)
      const next = new Map(known)
      if (after === undefined) next.delete(tabId)
      else next.set(tabId, after)
      return [{before, after}, next]
    }).pipe(
      Effect.tap(({before, after}) =>
        Effect.forEach(
          new Set([...(before?.sessionIds ?? []), ...(after?.sessionIds ?? [])]),
          (sessionId) => Effect.forkIn(syncPermissions(sessionId), work),
          {discard: true},
        ),
      ),
      Effect.map(({before}) => before),
    )

  const inTab = (tabId: BrowserTabId) => (call: PageCall) => call.tabId === tabId

  yield* ctx.event.on(['tab.opened', 'tab.updated', 'tab.closed', 'session.deleted'], (event) => {
    if (event.type === 'session.deleted') return deleted(event.data.sessionID)
    if (event.type === 'tab.closed')
      return hold(event.data.tabId, () => undefined).pipe(Effect.andThen(ended(inTab(event.data.tabId))))
    const {tabId, sessionIDs} = event.data
    if (event.type === 'tab.updated')
      return hold(tabId, (before) => ({connectionId: before?.connectionId, sessionIds: sessionIDs}))
    const {connectionId} = event.data
    return hold(tabId, () => ({connectionId, sessionIds: sessionIDs})).pipe(
      Effect.flatMap((before) => (before?.connectionId === connectionId ? Effect.void : ended(inTab(tabId)))),
    )
  })

  yield* ctx.browserTabs
    .sessions()
    .pipe(
      Effect.flatMap((open) =>
        Effect.forEach(open, (sessionId) => Effect.forkIn(syncPermissions(sessionId), work), {discard: true}),
      ),
    )
  yield* Effect.addFinalizer(() =>
    ctx.browserTabs.sessions().pipe(
      Effect.flatMap((open) =>
        Effect.forEach(open, (sessionId) => syncPermissions(sessionId, false), {
          concurrency: 'unbounded',
          discard: true,
        }),
      ),
    ),
  )

  return {
    run,
    runQueue,
    records: {
      ...records,
      capture: (sessionId: SessionId, toolCallId: string, bundle: PageCaptureBundle) =>
        records
          .capture(sessionId, toolCallId, bundle)
          .pipe(Effect.andThen(registration.events.emit('captures.saved', {sessionId}))),
    },
  }
})

const Change = PageChangeEntrySchema.omit({seq: true})
const Stored = z.json()

function fromStorage(storage: Context['storage']) {
  const every = (prefix: string, after?: string): Effect.Effect<StorageEntry[]> =>
    storage
      .scan({prefix, ...(after === undefined ? {} : {after})})
      .pipe(
        Effect.flatMap((page) =>
          page.next === undefined
            ? Effect.succeed([...page.entries])
            : every(prefix, page.next).pipe(Effect.map((rest) => [...page.entries, ...rest])),
        ),
      )
  const remove = (entries: readonly StorageEntry[]) =>
    Effect.forEach(entries, (entry) => storage.remove(entry.key), {concurrency: 'unbounded', discard: true})
  return {
    append: (sessionId: SessionId, change: Omit<PageChangeEntry, 'seq'>) =>
      Effect.suspend(() =>
        storage.set(
          `changes/${sessionId}/${String(change.ts).padStart(16, '0')}-${crypto.randomUUID()}`,
          Stored.parse(change),
        ),
      ).pipe(
        Effect.withSpan('PageConnection.change', {
          attributes: {verb: change.verb, element: change.ref ?? change.selector, args: change.args},
        }),
      ),
    changes: (sessionId: SessionId): Effect.Effect<PageChangeEntry[]> =>
      every(`changes/${sessionId}/`).pipe(
        Effect.map((entries) => entries.map((entry, index) => ({...Change.parse(entry.value), seq: index + 1}))),
      ),
    capture: (sessionId: SessionId, toolCallId: string, bundle: PageCaptureBundle) =>
      Effect.suspend(() => storage.set(`captures/${sessionId}/${toolCallId}`, Stored.parse(bundle))),
    captures: (sessionId: SessionId): Effect.Effect<SessionCaptures> =>
      every(`captures/${sessionId}/`).pipe(
        Effect.map((entries) => {
          const stored = entries.map((entry) => ({
            toolCallId: entry.key.slice(`captures/${sessionId}/`.length),
            bundle: PageCaptureBundleSchema.parse(entry.value),
          }))
          return {
            captures: stored.flatMap(({toolCallId, bundle}) =>
              [bundle.before, bundle.after].flatMap((capture) =>
                capture ? [{toolCallId, kind: capture.kind, capture}] : [],
              ),
            ),
            cssBundles: Object.fromEntries(
              stored.flatMap(({bundle}) => (bundle.cssBundles ?? []).map((css) => [css.hash, css.css])),
            ),
          }
        }),
      ),
    clear: (sessionId: SessionId) => every(`changes/${sessionId}/`).pipe(Effect.flatMap(remove)),
    forget: (sessionId: SessionId) =>
      Effect.all([every(`changes/${sessionId}/`), every(`captures/${sessionId}/`)]).pipe(
        Effect.flatMap(([changes, captures]) => remove([...changes, ...captures])),
      ),
  }
}
