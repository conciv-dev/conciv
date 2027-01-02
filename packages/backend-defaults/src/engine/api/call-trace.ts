import {z} from 'zod'
import type {EvlogError} from 'evlog'
import {Log} from '@internal/log/effect'
import {safeStringify} from '@conciv/protocol'
import {CallId} from '@conciv/protocol/schema/tool'
import {Effect, type Scope, Semaphore} from 'effect'
import {mirrorRunId} from '../runtime/outside-calls.js'
import type {Maker} from '@conciv/protocol/schema/identifier'
import {INIT_HARNESS_IDS, type InitHarnessId} from '@conciv/types/harness-types'
import {CONCIV_CLIENT_HEADER, CONCIV_ORIGIN_HEADER} from '@conciv/types/chat-types'
import {type ChatEvent, ChatEventType, outsideCallEvent, type OutsideCallPhase} from '@conciv/types/chat-event-types'
import {generateMessageId, outsideCallMessageId, type OutsideCallMetadataSchema} from '@conciv/types/chat-message-types'

const HubOriginSchema = z.object({
  origin: z.enum(['hub']).optional().catch(undefined),
  client: z.string().max(64).optional().catch(undefined),
})

const HubHarnessKindSchema = z.enum(INIT_HARNESS_IDS).nullable().catch(null)

export type HubOrigin = {client: string | null; harnessKind: InitHarnessId | null}

type CallMarker = z.infer<typeof OutsideCallMetadataSchema> | null

type CallRun = {threadId: string; live: boolean}

export type CallEnd = Exclude<OutsideCallPhase, 'running'>

type MirrorSink = {
  publish: (chunk: ChatEvent) => void
  record: (chunks: readonly ChatEvent[]) => Effect.Effect<void, EvlogError>
  driving: () => boolean
  scope: Scope.Scope
}

export function callTrace(header: (name: string) => string | null, ids: Maker) {
  const hub = hubOrigin(header)
  const callId = CallId.make('call_' + ids.ascending())
  const clock = {startedAt: Date.now()}
  const marker: CallMarker = hub === null ? null : {conciv: {origin: 'hub', client: hub.client, run: callId}}
  return {
    hub,
    callId,
    mark: (chunk: ChatEvent): ChatEvent => marked(chunk, marker),
    running: (): ChatEvent => outsideCall(callId, hub, 'running', {start: clock.startedAt, end: null}),
    start: (run: CallRun, toolName: string, input: unknown): ChatEvent[] => {
      clock.startedAt = Date.now()
      return [
        outsideCall(callId, hub, 'running', {start: clock.startedAt, end: null}),
        ...(run.live ? [] : [runStarted(run.threadId, callId)]),
        ...startChunks(
          callId,
          toolName,
          input,
          marker,
          clock.startedAt,
          run.live ? undefined : outsideCallMessageId(callId),
        ),
      ]
    },
    result: (run: CallRun, text: string, ended: CallEnd): ChatEvent[] => {
      const time = {start: clock.startedAt, end: Date.now()}
      return [
        resultChunk(callId, text, ended, marker, time),
        outsideCall(callId, hub, ended, time),
        ...(run.live ? [] : [runFinished(run.threadId, callId)]),
      ]
    },
    mirror: (run: CallRun, sink: MirrorSink) => mirrorRun(run, kept(run, marker), sink),
  }
}

function kept(run: CallRun, marker: CallMarker): boolean {
  return !run.live || marker !== null
}

function mirrorRun(run: CallRun, saved: boolean, sink: MirrorSink) {
  const recorded: ChatEvent[] = []
  const ordered = Semaphore.makeUnsafe(1).withPermits(1)
  let deferred = false
  const save = Effect.suspend(() => sink.record(recorded.slice())).pipe(
    Effect.catch((cause) =>
      Log.error('[hub] saving an outside call to the chat failed', {threadId: run.threadId, cause}),
    ),
  )
  const show = (chunks: readonly ChatEvent[]) =>
    Effect.sync(() => {
      for (const chunk of chunks) sink.publish(chunk)
    })
  return {
    publish: (chunks: readonly ChatEvent[]) =>
      ordered(
        Effect.gen(function* () {
          if (saved) {
            recorded.push(...chunks)
            if (sink.driving()) deferred = true
            else yield* save
          }
          yield* show(chunks)
        }),
      ),
    show: (chunks: readonly ChatEvent[]) => ordered(show(chunks)),
    settle: () =>
      ordered(
        Effect.gen(function* () {
          if (deferred) yield* Effect.forkIn(save, sink.scope)
        }),
      ),
  }
}

export function hubOrigin(header: (name: string) => string | null): HubOrigin | null {
  const parsed = HubOriginSchema.parse({
    origin: header(CONCIV_ORIGIN_HEADER) ?? undefined,
    client: header(CONCIV_CLIENT_HEADER) ?? undefined,
  })
  if (parsed.origin === undefined) return null
  const client = parsed.client ?? null
  return {client, harnessKind: HubHarnessKindSchema.parse(client)}
}

function marked(chunk: ChatEvent, marker: CallMarker): ChatEvent {
  if (marker === null) return chunk
  if (chunk.type === ChatEventType.TOOL_CALL_START || chunk.type === ChatEventType.TOOL_CALL_END) {
    return {...chunk, metadata: {...chunk.metadata, ...marker}}
  }
  if (chunk.type === ChatEventType.TOOL_CALL_RESULT) return {...chunk, metadata: {...chunk.metadata, ...marker}}
  return chunk
}

function outsideCall(
  callId: string,
  hub: HubOrigin | null,
  phase: OutsideCallPhase,
  time: {start: number; end: number | null},
): ChatEvent {
  return outsideCallEvent.create({
    callId,
    runId: mirrorRunId(callId),
    client: hub?.client ?? null,
    phase,
    startedAt: time.start,
    finishedAt: time.end,
  })
}

function runStarted(threadId: string, callId: string): ChatEvent {
  return {type: ChatEventType.RUN_STARTED, runId: mirrorRunId(callId), threadId}
}

function runFinished(threadId: string, callId: string): ChatEvent {
  return {type: ChatEventType.RUN_FINISHED, runId: mirrorRunId(callId), threadId, finishReason: 'stop'}
}

function startChunks(
  callId: string,
  toolName: string,
  input: unknown,
  marker: CallMarker,
  startedAt: number,
  parentMessageId: string | undefined,
): ChatEvent[] {
  const metadata = marker === null ? {} : {metadata: marker}
  return [
    {
      type: ChatEventType.TOOL_CALL_START,
      toolCallId: callId,
      toolCallName: toolName,
      ...(parentMessageId === undefined ? {} : {parentMessageId}),
      metadata: {...marker, time: {start: startedAt}},
    },
    {type: ChatEventType.TOOL_CALL_ARGS, toolCallId: callId, delta: safeStringify(input)},
    {type: ChatEventType.TOOL_CALL_END, toolCallId: callId, ...metadata},
  ]
}

const ENDED_TANSTACK: Record<CallEnd, {tanstack: Record<string, string>} | null> = {
  completed: null,
  failed: {tanstack: {state: 'output-error'}},
  aborted: {tanstack: {toolResultOutcome: 'cancelled'}},
}

function resultChunk(
  callId: string,
  text: string,
  ended: CallEnd,
  marker: CallMarker,
  time: {start: number; end: number},
): ChatEvent {
  const failure = ENDED_TANSTACK[ended]
  return {
    type: ChatEventType.TOOL_CALL_RESULT,
    messageId: generateMessageId(),
    toolCallId: callId,
    content: text || JSON.stringify({result: 'non-text content'}),
    metadata: {...marker, ...failure, time},
  }
}
