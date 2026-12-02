import type {Context} from '@conciv/backend-plugin-api/effect/plugin'
import * as Permission from '@conciv/backend-app-api/core/permission'
import * as Tool from '@conciv/protocol/schema/tool'
import {
  AgentRequestSchema,
  COMPOSER_LABEL,
  agentTools,
  describeEntry,
  UiAgent,
  type AgentAction,
  type AgentOutcome,
  type AgentRequest,
  type ObservedChange,
} from '@conciv/protocol/ui-agent'
import type {SessionId} from '@conciv/types/chat-types'
import {toolErrors} from '@conciv/errors'
import type {EvlogError} from 'evlog'
import {Cause, Deferred, Duration, Effect, Fiber, FiberSet, Option, Ref, Schema, Stream} from 'effect'

const ASK_TIMEOUT = Duration.minutes(5)

const REPLY_TIMEOUT = Duration.seconds(30)

const RECENT_CALLS = 64

const options: Tool.Options = {namespace: 'agent', codemode: true}

const HistoryInput = Schema.Union([
  Schema.Struct({op: Schema.optional(Schema.Literal('entries'))}),
  Schema.Struct({
    op: Schema.Literal('seek'),
    to: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).annotate({
      description: 'how many entries stay applied, counted from the first',
    }),
  }),
  Schema.Struct({
    op: Schema.Literal('undoSource'),
    source: Schema.String.annotate({description: 'the source whose changes are undone, like "agent"'}),
  }),
  Schema.Struct({op: Schema.Literal('clear')}),
])

type Invocation = ReturnType<typeof Permission.invocation>

type PendingCall = {
  readonly requestId: string
  readonly tabId: string
  readonly invocation: Invocation
  readonly reply: Deferred.Deferred<AgentOutcome>
  readonly gone: Deferred.Deferred<void>
  readonly asks: FiberSet.FiberSet<boolean>
}

type ActCall = {readonly callId: string; readonly sessionId: SessionId}

type HeardChange = {readonly sessionId: SessionId; readonly change: ObservedChange}

const isFields = (input: unknown): input is object => typeof input === 'object' && input !== null

const toolFailure = (message: string) => Effect.fail(Tool.makeError({message}))

const widgetFailure = (error: EvlogError) =>
  Effect.fail(Tool.makeError({message: error.message, error, metadata: {code: error.code, fix: error.fix}}))

const readRequest = ({
  name,
  input,
  callId,
}: {
  name: string
  input: unknown
  callId: string
}): Effect.Effect<AgentRequest, Tool.Error> => {
  const fields = isFields(input) ? input : {}
  const parsed = AgentRequestSchema.safeParse(
    name === 'history'
      ? {op: 'entries', ...fields, type: name, callId}
      : name === 'snapshot'
        ? {...fields, type: name}
        : {...fields, type: name, callId},
  )
  return parsed.success ? Effect.succeed(parsed.data) : toolFailure(parsed.error.message)
}

const isComposer = (change: ObservedChange) => change.component === 'editor' && change.label === COMPOSER_LABEL

const joins = (last: ObservedChange, next: ObservedChange) =>
  last.ref === next.ref &&
  last.key === next.key &&
  last.source === next.source &&
  last.reason === next.reason &&
  next.reason !== 'item-press' &&
  next.reason !== 'imperative'

const coalesce = (changes: readonly HeardChange[]) =>
  changes.reduce<readonly HeardChange[]>((kept, next) => {
    const last = kept.at(-1)
    if (last === undefined || !joins(last.change, next.change)) return [...kept, next]
    return [...kept.slice(0, -1), {...last, change: {...last.change, value: next.change.value}}]
  }, [])

const describeChanges = (changes: readonly HeardChange[]) =>
  changes.map(({change}) => describeEntry({...change, label: change.label ?? change.ref})).join('\n')

export const Plugin = {
  id: 'conciv.tool.agent',
  effect: Effect.fn('AgentTools.Plugin')(function* (ctx: Context) {
    const calls = yield* Ref.make<readonly PendingCall[]>([])
    const acts = yield* Ref.make<readonly ActCall[]>([])
    const heard = yield* Ref.make<readonly HeardChange[]>([])

    const findCall = (requestId: string) =>
      Ref.get(calls).pipe(Effect.map((pending) => pending.find((call) => call.requestId === requestId)))

    const sessionForTab = (tabId: string) =>
      ctx.browserTabs
        .sessions()
        .pipe(
          Effect.flatMap((sessions) =>
            Effect.findFirst(sessions, (sessionId) =>
              ctx.browserTabs.list(sessionId).pipe(Effect.map((listed) => listed.tabs.some((tab) => tab.id === tabId))),
            ),
          ),
        )

    const allowed = ({call, action}: {call: PendingCall; action: AgentAction}) => {
      const resource = action.label ?? action.ref
      return ctx.permission
        .assert({
          ...call.invocation,
          action: 'agent.act',
          resources: [resource],
          metadata: {confirm: action.confirm},
          ...(action.confirm === undefined ? {save: [resource]} : {fallback: 'ask' as const}),
        })
        .pipe(
          Effect.timeout(ASK_TIMEOUT),
          Effect.as(true),
          Effect.catch(() => Effect.succeed(false)),
          Effect.catchDefect((defect) => (Permission.isDeclined(defect) ? Effect.succeed(false) : Effect.die(defect))),
        )
    }

    const registration = yield* ctx.rpc
      .register(UiAgent, {
        result: ({requestId, outcome}) =>
          findCall(requestId).pipe(
            Effect.flatMap((call) => (call === undefined ? Effect.void : Deferred.succeed(call.reply, outcome))),
            Effect.asVoid,
          ),
        allow: ({requestId, action}) =>
          findCall(requestId).pipe(
            Effect.flatMap((call) =>
              call === undefined
                ? Effect.succeed(false)
                : FiberSet.run(call.asks, allowed({call, action})).pipe(Effect.flatMap(Fiber.join)),
            ),
            Effect.catchCause(() => Effect.succeed(false)),
          ),
        changed: ({tabId, change, callId}) =>
          Effect.gen(function* () {
            const sessionId = yield* sessionForTab(tabId)
            if (Option.isNone(sessionId)) return
            const own = (yield* Ref.get(acts)).some((act) => act.callId === callId && act.sessionId === sessionId.value)
            if (own) return
            yield* Ref.update(heard, (changes) => [...changes, {sessionId: sessionId.value, change}])
          }),
      })
      .pipe(Effect.orDie)

    const emitCancel = (call: PendingCall) =>
      registration.events
        .emit('cancel', {requestId: call.requestId, tabId: call.tabId})
        .pipe(Effect.catchCause((cause) => Effect.logWarning('[agent] cancelling a widget call failed', cause)))

    const silent = (call: PendingCall) =>
      Effect.sleep(REPLY_TIMEOUT).pipe(
        Effect.andThen(FiberSet.size(call.asks)),
        Effect.repeat({while: (asking) => asking > 0}),
        Effect.andThen(widgetFailure(toolErrors.WIDGET_SILENT())),
      )

    const ended = (call: PendingCall) =>
      Effect.gen(function* () {
        if (!(yield* Deferred.isDone(call.reply))) yield* emitCancel(call)
        yield* FiberSet.clear(call.asks)
        yield* FiberSet.awaitEmpty(call.asks)
        yield* Ref.update(calls, (pending) => pending.filter((entry) => entry !== call))
      })

    const exchange = ({request, context}: {request: AgentRequest; context: Tool.Context}) =>
      Effect.gen(function* () {
        const listed = yield* ctx.browserTabs.list(context.sessionId)
        const tab = listed.tabs.find((entry) => entry.id === listed.focusedTabId) ?? listed.tabs[0]
        if (tab === undefined) return yield* widgetFailure(toolErrors.WIDGET_MISSING())
        const call: PendingCall = {
          requestId: crypto.randomUUID(),
          tabId: tab.id,
          invocation: Permission.invocation(context),
          reply: yield* Deferred.make<AgentOutcome>(),
          gone: yield* Deferred.make<void>(),
          asks: yield* FiberSet.make<boolean>(),
        }
        yield* Ref.update(calls, (pending) => [...pending, call])
        if (request.type === 'act' || request.type === 'history')
          yield* Ref.update(acts, (recent) =>
            [...recent, {callId: request.callId, sessionId: context.sessionId}].slice(-RECENT_CALLS),
          )
        const outcome = yield* Effect.gen(function* () {
          yield* registration.events
            .emit('call', {requestId: call.requestId, tabId: call.tabId, request})
            .pipe(Effect.catchCause(() => widgetFailure(toolErrors.WIDGET_LEFT())))
          return yield* Effect.raceFirst(
            Deferred.await(call.reply),
            Effect.raceFirst(
              Deferred.await(call.gone).pipe(Effect.andThen(widgetFailure(toolErrors.WIDGET_LEFT()))),
              silent(call),
            ),
          )
        }).pipe(Effect.ensuring(ended(call)))
        if (outcome.type === 'failure') return yield* toolFailure(outcome.message)
        return {output: outcome.value, tabId: tab.id}
      }).pipe(Effect.scoped)

    const run = ({tool, request, context}: {tool: string; request: AgentRequest; context: Tool.Context}) =>
      exchange({request, context}).pipe(
        Effect.timed,
        Effect.tap(([duration, answer]) =>
          Effect.logInfo('[agent] tool call').pipe(
            Effect.annotateLogs({
              tool,
              sessionId: context.sessionId,
              tabId: answer.tabId,
              durationMs: Duration.toMillis(duration),
              ok: true,
            }),
          ),
        ),
        Effect.map(([, answer]) => ({output: answer.output})),
        Effect.tapCause((cause) =>
          Effect.logInfo('[agent] tool call').pipe(
            Effect.annotateLogs({
              tool,
              sessionId: context.sessionId,
              ok: false,
              error: Cause.hasInterruptsOnly(cause) ? 'interrupted' : Cause.pretty(cause),
            }),
          ),
        ),
      )

    const call = ({tool, input, context}: {tool: string; input: unknown; context: Tool.Context}) =>
      readRequest({name: tool, input, callId: context.id}).pipe(
        Effect.flatMap((request) => run({tool, request, context})),
      )

    yield* ctx.tool
      .transform((editor) => {
        editor.namespace({
          name: 'agent',
          description:
            "The conciv widget's own components, as the person sees them: list them, act on them, find them, and read or undo what changed.",
        })
        agentTools.forEach((tool) =>
          editor.add({
            name: tool.name,
            description: tool.description,
            input: tool.inputSchema,
            output: Schema.Json,
            options,
            execute: (input, context) => call({tool: tool.name, input, context}),
          }),
        )
        editor.add({
          name: 'history',
          description:
            'Reads and moves through the changes made in the widget: entries lists them, seek keeps the first entries applied and undoes the rest, undoSource undoes every change from one source, like "agent", and clear empties the list.',
          input: HistoryInput,
          output: Schema.Json,
          options,
          execute: (input, context) => call({tool: 'history', input, context}),
        })
      })
      .pipe(Effect.orDie)

    yield* ctx.event.subscribe({types: ['tab.closed']}).pipe(
      Stream.runForEach((event) =>
        Ref.get(calls).pipe(
          Effect.flatMap((pending) =>
            Effect.forEach(
              pending.filter((entry) => entry.tabId === event.data.tabId),
              (entry) => Deferred.succeed(entry.gone, undefined),
              {discard: true},
            ),
          ),
        ),
      ),
      Effect.catchCause((cause) => Effect.logWarning('[agent] stopped following browser tabs', cause)),
      Effect.forkScoped({startImmediately: true}),
    )

    yield* ctx.session.hook('context', (event) =>
      Ref.modify(heard, (changes) => [
        changes.filter((entry) => entry.sessionId === event.sessionId),
        changes.filter((entry) => entry.sessionId !== event.sessionId),
      ]).pipe(
        Effect.map((taken) => coalesce(taken.filter((entry) => !isComposer(entry.change)))),
        Effect.map((told) => {
          if (told.length > 0) event.messages.push({role: 'user', content: describeChanges(told)})
        }),
      ),
    )
  }),
}
