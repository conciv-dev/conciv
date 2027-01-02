import {ORPCError} from '@orpc/server'
import {testKitErrors} from '@conciv/errors'
import type {UiAnswerValue} from '@conciv/types/ui-types'
import type {UsageSnapshot} from '@conciv/types/usage-types'
import type {PermissionReply} from '@conciv/types/chat-types'
import type {ChatHydration, SessionMeta} from '@conciv/protocol'
import {aborted, channel, type Channel} from './fake-channel.js'
import {type PermissionEvent, type PermissionRows, transitionPermission} from '@conciv/types/permission-rows'
import {
  type ChatMessage,
  type ChatMetadata,
  type ChatPart,
  outsideCallMessageId,
} from '@conciv/types/chat-message-types'
import {
  type AskedCall,
  type ExecuteDeps,
  type ExecuteOutcome,
  type ExecuteSink,
  executeTool,
  NOT_APPROVED,
} from './fake-execute.js'
import {
  type ChatEvent,
  ChatEventType,
  messageReceivedEvent,
  outsideCallEvent,
  type OutsideCallPhase,
  type RunLifecycle,
  runLifecycleEvent,
  sessionRunEvent,
} from '@conciv/types/chat-event-types'
import type {
  Call,
  FakeAsk,
  FakeEngineOptions,
  FakeGate,
  FakeOutside,
  FakeOutsideAgent,
  FakeOutsideReply,
  FakePlacedCall,
  FakePlacement,
  FakeReply,
  FakeSend,
  FakeSynthetic,
  Promisable,
} from './fake-types.js'

type RunKind = 'turn' | 'compact'

type Run = {
  readonly id: string
  readonly sessionId: string
  readonly kind: RunKind
  readonly startedAt: number
  readonly events: ChatEvent[]
  readonly waiting: Set<() => void>
  readonly stopped: AbortController
  readonly harnessId: string
  readonly model: string | null
  usage: UsageSnapshot | null
  ended: Ended | null
}

type Ended = {
  readonly status: 'completed' | 'failed' | 'aborted'
  readonly finishedAt: number
  readonly error: string | null
  readonly errorCode: string | null
}

type RunsQuery = {
  readonly sessionId?: string | undefined
  readonly status?: readonly string[] | undefined
  readonly since?: number | undefined
  readonly until?: number | undefined
  readonly limit: number
  readonly cursor?: string | undefined
}

type Turn = {readonly run: Run; readonly messageId: string; readonly parts: ChatPart[]}

type Held = {readonly reply: FakeReply} | {readonly gate: PromiseWithResolvers<void>; readonly started: () => void}

type Pending = {
  readonly approvalId: string
  readonly settle: (reply: PermissionReply) => void
}

type Phase = RunLifecycle['phase']

type ChatStore = {
  readonly sessions: Map<string, SessionMeta>
  readonly history: Map<string, ChatMessage[]>
  readonly touch: () => void
  readonly now: () => number
  readonly ensure: (sessionId: string, opening: readonly ChatMessage[]) => void
  readonly setUsage: (sessionId: string, usage: UsageSnapshot) => void
  readonly addMarker: (sessionId: string, afterMessageId: string | null) => void
  readonly place: (call: FakePlacedCall) => FakePlacement
}

const CHARS_PER_TOKEN = 4

const INTERRUPTED = 'Tool execution interrupted'

const STOPPED = 'the run was stopped'

const OUTSIDE_PHASE: Record<ExecuteOutcome['kind'], Exclude<OutsideCallPhase, 'running'>> = {
  done: 'completed',
  failed: 'failed',
  denied: 'failed',
  stopped: 'aborted',
}

const STOPPED_METADATA = {tanstack: {stopReason: 'aborted'}}

const COMPACTION: ChatMetadata = {conciv: {compaction: true}}

function inputRecord(input: unknown): Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input) ? {...input} : {}
}

function wake(run: Run): void {
  const waiting = [...run.waiting]
  run.waiting.clear()
  waiting.forEach((resolve) => resolve())
}

function changed(run: Run, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve) => {
    run.waiting.add(resolve)
    signal?.addEventListener('abort', () => resolve(), {once: true})
  })
}

async function* follow(run: Run, signal: AbortSignal | undefined): AsyncGenerator<ChatEvent> {
  let index = 0
  for (;;) {
    const event = run.events[index]
    if (event !== undefined) {
      index += 1
      yield event
      continue
    }
    if (run.ended !== null || signal?.aborted === true) return
    await changed(run, signal)
  }
}

async function runEnded(run: Run): Promise<void> {
  while (run.ended === null) await changed(run, undefined)
}

async function* noEvents(): AsyncGenerator<ChatEvent> {}

function runStatus(run: Run): Ended['status'] | 'running' {
  return run.ended?.status ?? 'running'
}

function newestFirst(left: Run, right: Run): number {
  if (left.startedAt !== right.startedAt) return right.startedAt - left.startedAt
  if (left.id === right.id) return 0
  return left.id < right.id ? 1 : -1
}

function comesAfterCursor(run: Run, cursor: string | undefined): boolean {
  if (cursor === undefined) return true
  const split = cursor.indexOf(':')
  const startedAt = Number(cursor.slice(0, split))
  const runId = cursor.slice(split + 1)
  return run.startedAt < startedAt || (run.startedAt === startedAt && run.id < runId)
}

function matchesSessionAndStatus(run: Run, query: RunsQuery): boolean {
  return (
    (query.sessionId === undefined || run.sessionId === query.sessionId) &&
    (query.status === undefined || query.status.length === 0 || query.status.includes(runStatus(run)))
  )
}

function startsInWindow(run: Run, query: RunsQuery): boolean {
  return (
    (query.since === undefined || run.startedAt >= query.since) &&
    (query.until === undefined || run.startedAt <= query.until)
  )
}

function matchesQuery(run: Run, query: RunsQuery): boolean {
  return matchesSessionAndStatus(run, query) && startsInWindow(run, query) && comesAfterCursor(run, query.cursor)
}

function toListedRun(run: Run) {
  return {
    runId: run.id,
    sessionId: run.sessionId,
    harnessId: run.harnessId,
    model: run.model,
    status: runStatus(run),
    startedAt: run.startedAt,
    finishedAt: run.ended?.finishedAt ?? null,
    durationMs: run.ended === null ? null : run.ended.finishedAt - run.startedAt,
    error: run.ended?.error ?? null,
    errorCode: run.ended?.errorCode ?? null,
    usage: run.usage,
  }
}

function readRate(
  tokensPerSecond: FakeEngineOptions['tokensPerSecond'],
): Promise<number | undefined> | number | undefined {
  return typeof tokensPerSecond === 'function' ? tokensPerSecond() : tokensPerSecond
}

function textChunks(text: string, tokensPerSecond: FakeEngineOptions['tokensPerSecond']): string[] {
  if (tokensPerSecond === undefined) return [text]
  return Array.from({length: Math.ceil(text.length / CHARS_PER_TOKEN)}, (_, index) =>
    text.slice(index * CHARS_PER_TOKEN, (index + 1) * CHARS_PER_TOKEN),
  )
}

function pause(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, milliseconds)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        resolve()
      },
      {once: true},
    )
  })
}

function savedToDisk(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

function serialized(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value)
}

function isLater(result: unknown): result is () => unknown {
  return typeof result === 'function'
}

function openCalls(parts: readonly ChatPart[]): Extract<ChatPart, {type: 'tool-call'}>[] {
  const answered = parts.flatMap((part) => (part.type === 'tool-result' ? [part.toolCallId] : []))
  return parts.flatMap((part) => (part.type === 'tool-call' && !answered.includes(part.id) ? [part] : []))
}

function outsideText(text: string, isError = false): FakeOutsideReply {
  return isError ? {content: [{type: 'text', text}], isError} : {content: [{type: 'text', text}]}
}

function noOutsideSession(): never {
  throw testKitErrors.FAKE_OUTSIDE_WITHOUT_SESSION()
}

function turnStart(history: readonly ChatMessage[], index: number): number {
  const found = history.slice(0, index + 1).findLastIndex((message) => message.role === 'user')
  return found < 0 ? 0 : found
}

function historyWindow(
  history: readonly ChatMessage[],
  input: {limit?: number | undefined; before?: string | undefined},
): Pick<ChatHydration, 'messages' | 'page'> {
  if (input.limit === undefined && input.before === undefined) return {messages: [...history]}
  const end = input.before === undefined ? history.length : history.findIndex((message) => message.id === input.before)
  if (end < 0) return {messages: [], page: {truncated: false}}
  const start = turnStart(history, Math.max(end - (input.limit ?? end), 0))
  const messages = history.slice(start, end)
  const first = messages[0]
  if (start === 0 || first === undefined) return {messages, page: {truncated: false}}
  return {messages, page: {truncated: true, cursor: first.id}}
}

export function createChat(
  store: ChatStore,
  options: Pick<FakeEngineOptions, 'tools' | 'tokensPerSecond'>,
  readTurn: (messages: readonly unknown[]) => ChatMessage[],
) {
  const script: Held[] = []
  const runs = new Map<string, Run>()
  const outsideStops = new Map<string, AbortController>()
  const sent: FakeSend[] = []
  const pending: Pending[] = []
  const permissionRows: {open: PermissionRows} = {open: {}}
  const harnesses = new Map<string, string>()
  const pushes = new Map<string, Channel<ChatEvent>>()
  const lastRuns = new Map<string, RunLifecycle>()
  const questions = new Map<string, (value: UiAnswerValue) => void>()
  const sessionPush = (sessionId: string): Channel<ChatEvent> => {
    const found = pushes.get(sessionId) ?? channel<ChatEvent>()
    pushes.set(sessionId, found)
    return found
  }
  const setRunning = (sessionId: string, running: boolean): void => {
    const meta = store.sessions.get(sessionId)
    if (meta === undefined) return
    const at = store.now()
    store.sessions.set(sessionId, {...meta, running, updatedAt: at, lastRunAt: at})
    store.touch()
  }
  const record = (run: Run, event: ChatEvent): void => {
    run.events.push(event)
    wake(run)
  }
  const lifecycle = (run: Run, phase: Phase, error: string | null): ChatEvent => {
    const now = Date.now()
    const data: RunLifecycle = {
      runId: run.id,
      phase,
      startedAt: run.startedAt,
      finishedAt: phase === 'running' ? null : now,
      serverNow: now,
      error,
    }
    lastRuns.set(run.sessionId, data)
    return runLifecycleEvent.create(data)
  }
  const saveMessage = (sessionId: string, message: ChatMessage): void => {
    const history = store.history.get(sessionId) ?? []
    const index = history.findIndex((saved) => saved.id === message.id)
    store.history.set(sessionId, index < 0 ? [...history, message] : history.with(index, message))
  }
  const recordSend = (sessionId: string, messages: readonly unknown[]): ChatMessage[] => {
    const turn = readTurn(messages)
    sent.push({sessionId, messages: turn})
    return turn
  }
  const permissionEvent = (event: PermissionEvent): void => {
    const next = transitionPermission(permissionRows.open, event)
    permissionRows.open = next.state
    next.rows.forEach(({sessionId, chunk}) => {
      sessionPush(sessionId).push(chunk)
      if (chunk.type !== ChatEventType.ACTIVITY_SNAPSHOT) return
      saveMessage(sessionId, {
        id: chunk.messageId,
        role: 'activity',
        parts: [{type: 'activity', activityType: chunk.activityType, content: chunk.content}],
      })
    })
  }
  const ask = (sessionId: string, call: AskedCall, request: FakeAsk, signal: AbortSignal): Promise<PermissionReply> => {
    const approvalId = `per_${crypto.randomUUID()}`
    const settled = Promise.withResolvers<PermissionReply>()
    pending.push({approvalId, settle: settled.resolve})
    permissionEvent({
      type: 'asked',
      ask: {
        requestId: approvalId,
        sessionId,
        title: call.toolName,
        toolCallId: call.toolCallId,
        input: inputRecord(call.input),
        always: request.always ?? false,
      },
    })
    const stopped = aborted(signal).then((): 'stopped' => 'stopped')
    return Promise.race([settled.promise, stopped]).then((reply): PermissionReply => {
      const index = pending.findIndex((card) => card.approvalId === approvalId)
      if (index >= 0) pending.splice(index, 1)
      if (reply === 'stopped') {
        permissionEvent({type: 'cancelled', requestId: approvalId})
        return 'reject'
      }
      permissionEvent({type: 'replied', requestId: approvalId, reply})
      return reply
    })
  }
  const answer = (toolCallId: string, signal: AbortSignal): Promise<UiAnswerValue> => {
    const answered = Promise.withResolvers<UiAnswerValue>()
    questions.set(toolCallId, answered.resolve)
    void aborted(signal).then(() => questions.delete(toolCallId))
    return answered.promise
  }
  const executeDeps = (sessionId: string): ExecuteDeps => ({
    tools: options.tools,
    ask: (call, request, signal) => ask(sessionId, call, request, signal),
    answer,
  })
  const next = async (): Promise<FakeReply> => {
    const held = script.shift()
    if (held === undefined) throw testKitErrors.FAKE_NO_REPLY_LEFT()
    if ('reply' in held) return held.reply
    held.started()
    await held.gate.promise
    return next()
  }
  const finish = (
    turn: Turn,
    phase: Ended['status'],
    last: ChatEvent | undefined,
    error: string | null,
    errorCode: string | null = null,
  ): true => {
    const {run, messageId} = turn
    record(run, lifecycle(run, phase, error))
    if (last !== undefined) record(run, last)
    const message: ChatMessage = {id: messageId, role: 'assistant', parts: [...turn.parts]}
    const stamped = run.kind === 'compact' ? {...message, metadata: COMPACTION} : message
    saveMessage(run.sessionId, phase === 'aborted' ? {...stamped, metadata: STOPPED_METADATA} : stamped)
    const harnessId = store.sessions.get(run.sessionId)?.harnessKind
    if (harnessId !== undefined) harnesses.set(messageId, harnessId)
    run.ended = {status: phase, finishedAt: Date.now(), error, errorCode}
    wake(run)
    setRunning(run.sessionId, false)
    return true
  }
  const result = (turn: Turn, toolCallId: string, content: string, metadata?: Record<string, unknown>): void =>
    record(turn.run, {
      type: ChatEventType.TOOL_CALL_RESULT,
      messageId: turn.messageId,
      toolCallId,
      content,
      ...(metadata === undefined ? {} : {metadata}),
    })
  const stopTurn = async (turn: Turn): Promise<true> => {
    await savedToDisk()
    openCalls(turn.parts).forEach((call) => {
      result(turn, call.id, JSON.stringify({error: INTERRUPTED}), {tanstack: {state: 'output-error'}})
      turn.parts.push({
        type: 'tool-result',
        toolCallId: call.id,
        content: INTERRUPTED,
        state: 'error',
        error: INTERRUPTED,
      })
    })
    return finish(turn, 'aborted', undefined, null)
  }
  const streamText = async (turn: Turn, text: string): Promise<void> => {
    const {run, messageId} = turn
    const metadata = run.kind === 'compact' ? {metadata: COMPACTION} : {}
    record(run, {type: ChatEventType.TEXT_MESSAGE_START, messageId, role: 'assistant', ...metadata})
    for (const delta of textChunks(text, options.tokensPerSecond)) {
      const rate = await readRate(options.tokensPerSecond)
      if (rate !== undefined) await pause(1000 / rate, run.stopped.signal)
      if (run.stopped.signal.aborted) return
      record(run, {type: ChatEventType.TEXT_MESSAGE_CONTENT, messageId, delta})
    }
    record(run, {type: ChatEventType.TEXT_MESSAGE_END, messageId})
  }
  const say = async (turn: Turn, reply: Extract<FakeReply, {kind: 'text'}>): Promise<boolean> => {
    const {run} = turn
    await streamText(turn, reply.text)
    if (run.stopped.signal.aborted) return stopTurn(turn)
    turn.parts.push({type: 'text', content: reply.text})
    if (!reply.ends) return false
    return finish(
      turn,
      'completed',
      {type: ChatEventType.RUN_FINISHED, threadId: run.sessionId, runId: run.id, finishReason: 'stop'},
      null,
    )
  }
  const think = (turn: Turn, text: string): false => {
    const {run} = turn
    const messageId = `${turn.messageId}-thinking-${turn.parts.length}`
    record(run, {type: ChatEventType.REASONING_START, messageId})
    record(run, {type: ChatEventType.REASONING_MESSAGE_START, messageId, role: 'reasoning'})
    record(run, {type: ChatEventType.REASONING_MESSAGE_CONTENT, messageId, delta: text})
    record(run, {type: ChatEventType.REASONING_MESSAGE_END, messageId})
    record(run, {type: ChatEventType.REASONING_END, messageId})
    turn.parts.push({type: 'thinking', content: text})
    return false
  }
  const fail = (turn: Turn, reply: Extract<FakeReply, {kind: 'failAfter'}>): true => {
    const error: ChatEvent =
      reply.code === undefined
        ? {type: ChatEventType.RUN_ERROR, message: reply.message}
        : {type: ChatEventType.RUN_ERROR, message: reply.message, code: reply.code}
    return finish(turn, 'failed', error, reply.message, reply.code ?? null)
  }
  const placeInTab = (run: Run, reply: Extract<FakeReply, {kind: 'toolCall'}>): FakePlacement | undefined => {
    if (options.tools?.[reply.name]?.asksForTab !== true) return undefined
    const named = inputRecord(reply.input)['tabId']
    return store.place({
      callId: reply.id,
      sessionId: run.sessionId,
      client: null,
      tabId: typeof named === 'string' ? named : undefined,
    })
  }
  const refuse = (turn: Turn, toolCallId: string, message: string): false => {
    const content = JSON.stringify({error: message})
    result(turn, toolCallId, content, {tanstack: {state: 'output-error'}})
    turn.parts.push({type: 'tool-result', toolCallId, content, state: 'error'})
    return false
  }
  const callTool = async (turn: Turn, reply: Extract<FakeReply, {kind: 'toolCall'}>): Promise<boolean> => {
    const {run, messageId} = turn
    const args = JSON.stringify(reply.input ?? {})
    record(run, {
      type: ChatEventType.TOOL_CALL_START,
      toolCallId: reply.id,
      toolCallName: reply.name,
      parentMessageId: messageId,
    })
    record(run, {type: ChatEventType.TOOL_CALL_ARGS, toolCallId: reply.id, delta: args})
    record(run, {type: ChatEventType.TOOL_CALL_END, toolCallId: reply.id})
    const callPart: ChatPart = {
      type: 'tool-call',
      id: reply.id,
      name: reply.name,
      arguments: args,
      state: 'input-complete',
    }
    turn.parts.push(callPart)
    const placement = placeInTab(run, reply)
    if (placement !== undefined && 'error' in placement) return refuse(turn, reply.id, placement.error)
    try {
      const asked = options.tools?.[reply.name]?.ask
      if (asked !== undefined) {
        const call = {toolCallId: reply.id, toolName: asked.title ?? reply.name, input: reply.input, runId: run.id}
        const decision = await ask(run.sessionId, call, asked, run.stopped.signal)
        if (run.stopped.signal.aborted) return stopTurn(turn)
        if (decision === 'reject') {
          const content = JSON.stringify({error: NOT_APPROVED})
          result(turn, reply.id, content, {tanstack: {state: 'output-error', toolResultOutcome: 'denied'}})
          turn.parts.push({type: 'tool-result', toolCallId: reply.id, content, state: 'error', outcome: 'denied'})
          return false
        }
      }
      const settled = isLater(reply.result) ? reply.result() : reply.result
      const value: unknown = await Promise.race([settled, aborted(run.stopped.signal)])
      if (run.stopped.signal.aborted) return await stopTurn(turn)
      const content = serialized(value)
      turn.parts.splice(turn.parts.indexOf(callPart), 1, {...callPart, output: value})
      result(turn, reply.id, content, reply.failed ? {tanstack: {state: 'output-error'}} : undefined)
      turn.parts.push({type: 'tool-result', toolCallId: reply.id, content, state: reply.failed ? 'error' : 'complete'})
      return false
    } finally {
      if (placement !== undefined && 'release' in placement) placement.release()
    }
  }
  const execute = async (turn: Turn, reply: Extract<FakeReply, {kind: 'execute'}>): Promise<boolean> => {
    const {run} = turn
    const sink: ExecuteSink = {
      emit: (event) => record(run, event),
      part: (part) => turn.parts.push(part),
      row: (message) => saveMessage(run.sessionId, message),
      origin: 'chat',
      marker: {},
      messageId: turn.messageId,
      runId: run.id,
      signal: run.stopped.signal,
    }
    const outcome = await executeTool(executeDeps(run.sessionId), sink, reply)
    if (outcome.kind === 'stopped') return stopTurn(turn)
    return false
  }
  const playReply = (turn: Turn, reply: FakeReply): Promisable<boolean> => {
    if (reply.kind === 'hang') return aborted(turn.run.stopped.signal).then(() => stopTurn(turn))
    if (reply.kind === 'failAfter') return fail(turn, reply)
    if (reply.kind === 'text') return say(turn, reply)
    if (reply.kind === 'thinking') return think(turn, reply.text)
    if (reply.kind === 'execute') return execute(turn, reply)
    if (reply.kind === 'usage') {
      store.setUsage(turn.run.sessionId, reply.usage)
      turn.run.usage = reply.usage
      return false
    }
    return callTool(turn, reply)
  }
  const play = async (run: Run): Promise<void> => {
    const turn: Turn = {run, messageId: `msg_${crypto.randomUUID()}`, parts: []}
    record(run, {type: ChatEventType.RUN_STARTED, threadId: run.sessionId, runId: run.id})
    record(run, lifecycle(run, 'running', null))
    setRunning(run.sessionId, true)
    for (;;) {
      const reply = await Promise.race([next(), aborted(run.stopped.signal).then(() => undefined)])
      if (reply === undefined || run.stopped.signal.aborted) {
        await stopTurn(turn)
        return
      }
      if (await playReply(turn, reply)) return
    }
  }
  const start = (sessionId: string, runId: string, kind: RunKind): Run => {
    const session = store.sessions.get(sessionId)
    const run: Run = {
      id: runId,
      sessionId,
      kind,
      startedAt: Date.now(),
      events: [],
      waiting: new Set(),
      stopped: new AbortController(),
      harnessId: session?.harnessKind ?? 'engine',
      model: session?.model ?? null,
      usage: null,
      ended: null,
    }
    runs.set(runId, run)
    void play(run)
    sessionPush(sessionId).push(sessionRunEvent.create({runId}))
    return run
  }
  const outsideCall = async (agent: FakeOutsideAgent, name: string, input: unknown): Promise<FakeOutsideReply> => {
    if (options.tools?.[name] === undefined) return outsideText(`Unknown tool: ${name}`, true)
    const sessionId = agent.session ?? noOutsideSession()
    const callId = `call_${crypto.randomUUID().replaceAll('-', '')}`
    const messageId = outsideCallMessageId(callId)
    const runId = `mirror-${callId}`
    const stop = new AbortController()
    outsideStops.set(runId, stop)
    const startedAt = Date.now()
    const push = sessionPush(sessionId)
    const announce = (phase: OutsideCallPhase) =>
      push.push(
        outsideCallEvent.create({
          callId,
          runId,
          client: agent.client ?? null,
          phase,
          startedAt,
          finishedAt: phase === 'running' ? null : Date.now(),
        }),
      )
    const parts: ChatPart[] = []
    const sink: ExecuteSink = {
      emit: (event) => push.push(event),
      part: (part) => {
        parts.push(part)
        saveMessage(sessionId, {id: messageId, role: 'assistant', parts: [...parts]})
      },
      row: (message) => saveMessage(sessionId, message),
      origin: 'hub',
      marker: {conciv: {origin: 'hub', client: agent.client ?? null, run: callId}},
      messageId,
      runId: null,
      signal: stop.signal,
    }
    announce('running')
    push.push({type: ChatEventType.RUN_STARTED, runId, threadId: sessionId})
    const outcome = await executeTool(executeDeps(sessionId), sink, {id: callId, name, input})
    outsideStops.delete(runId)
    announce(OUTSIDE_PHASE[outcome.kind])
    push.push({type: ChatEventType.RUN_FINISHED, runId, threadId: sessionId, finishReason: 'stop'})
    if (outcome.kind === 'denied') return outsideText(NOT_APPROVED, true)
    if (outcome.kind === 'failed') return outsideText(outcome.message, true)
    if (outcome.kind === 'stopped') return outsideText(STOPPED, true)
    return outsideText(JSON.stringify(outcome.value))
  }
  const synthetic = (sessionId: string, notice: FakeSynthetic): Promise<void> => {
    saveMessage(sessionId, {
      id: `msg_${crypto.randomUUID()}`,
      role: 'user',
      parts: [{type: 'text', content: notice.text}],
      metadata: {conciv: {synthetic: {description: notice.description, metadata: notice.metadata}}},
    })
    store.touch()
    if (notice.resume === false) return Promise.resolve()
    return runEnded(start(sessionId, `run_${crypto.randomUUID()}`, 'turn'))
  }
  const compact = async (sessionId: string): Promise<{ok: true}> => {
    const active = [...runs.values()].filter((run) => run.sessionId === sessionId && run.ended === null)
    active.forEach((run) => run.stopped.abort())
    await Promise.all(active.map(runEnded))
    store.addMarker(sessionId, store.history.get(sessionId)?.at(-1)?.id ?? null)
    await runEnded(start(sessionId, `run_${crypto.randomUUID()}`, 'compact'))
    return {ok: true}
  }
  const listRuns = (query: RunsQuery) => {
    const matching = [...runs.values()].filter((run) => matchesQuery(run, query)).toSorted(newestFirst)
    const page = matching.slice(0, query.limit)
    const last = page.at(-1)
    return {
      runs: page.map(toListedRun),
      next: matching.length > query.limit && last !== undefined ? `${last.startedAt}:${last.id}` : null,
    }
  }
  return {
    synthetic,
    compact,
    listRuns,
    reply: (replies: readonly FakeReply[]) => replies.forEach((reply) => script.push({reply})),
    gate: (): FakeGate => {
      const gate = Promise.withResolvers<void>()
      const started = Promise.withResolvers<void>()
      script.push({gate, started: started.resolve})
      return {started: started.promise, release: () => gate.resolve()}
    },
    sent: () => sent,
    recordSend,
    outside: (agent: FakeOutsideAgent): FakeOutside => ({
      call: (name, input) => outsideCall(agent, name, input),
      discover: async (names) =>
        outsideText(
          names.map((name) => (options.tools?.[name] === undefined ? `Unknown tool: ${name}` : name)).join('\n'),
        ),
    }),
    handlers: {
      events: ({sessionId}: {sessionId: string}, call: Call) => sessionPush(sessionId).read(call.signal),
      send: (
        {
          sessionId,
          runId,
          messages,
          ...pick
        }: {sessionId: string; runId: string; messages: unknown[]} & Partial<Pick<SessionMeta, 'model' | 'effort'>>,
        call: Call,
      ) => {
        const turn = recordSend(sessionId, messages)
        store.ensure(sessionId, turn)
        const meta = store.sessions.get(sessionId)
        if (meta !== undefined)
          store.sessions.set(sessionId, {
            ...meta,
            model: pick.model ?? meta.model,
            effort: pick.effort === undefined ? meta.effort : pick.effort,
          })
        const history = store.history.get(sessionId) ?? []
        const ids = new Set(history.map((message) => message.id))
        store.history.set(sessionId, [...history, ...turn.filter((message) => !ids.has(message.id))])
        const run = start(sessionId, runId, 'turn')
        const messageId = turn.findLast((message) => message.role === 'user')?.id
        if (messageId) record(run, messageReceivedEvent.create({runId, messageId}))
        return follow(run, call.signal)
      },
      join: ({runId}: {runId: string}, call: Call) => {
        const run = runs.get(runId)
        if (run === undefined) return noEvents()
        return follow(run, call.signal)
      },
      hydrate: (input: {sessionId: string; limit?: number | undefined; before?: string | undefined}) => {
        const {sessionId} = input
        const active = [...runs.values()].find((run) => run.sessionId === sessionId && run.ended === null)
        const window = historyWindow(store.history.get(sessionId) ?? [], input)
        return {
          ...window,
          messageHarness: Object.fromEntries(
            window.messages.flatMap((message) => {
              const harnessId = harnesses.get(message.id)
              return harnessId === undefined ? [] : [[message.id, harnessId]]
            }),
          ),
          activeRun: active === undefined ? null : {runId: active.id},
          lastRun: lastRuns.get(sessionId) ?? null,
          interrupts: null,
        }
      },
      stop: async ({runIds = []}: {runIds?: string[]}) => {
        runIds.forEach((runId) => outsideStops.get(runId)?.abort())
        const stopping = runIds.flatMap((runId) => {
          const run = runs.get(runId)
          return run === undefined ? [] : [run]
        })
        stopping.forEach((run) => run.stopped.abort())
        await Promise.all(stopping.map(runEnded))
        return {ok: true as const}
      },
      permissionDecision: ({approvalId, reply}: {sessionId: string; approvalId: string; reply: PermissionReply}) => {
        const card = pending.find((found) => found.approvalId === approvalId)
        if (card === undefined) throw new ORPCError('UNKNOWN_REQUEST', {message: 'no pending approval'})
        card.settle(reply)
        return {ok: true as const}
      },
      uiReply: ({toolCallId, value}: {toolCallId: string; value: UiAnswerValue}) => {
        const waiting = questions.get(toolCallId)
        if (waiting === undefined) throw new ORPCError('UNKNOWN_REQUEST', {message: 'no pending ui question'})
        questions.delete(toolCallId)
        waiting(value)
        return {ok: true as const}
      },
    },
  }
}
