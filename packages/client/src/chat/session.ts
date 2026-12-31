import {createHandoff} from './handoff.js'
import {createStore} from 'solid-js/store'
import {clientErrors} from '@conciv/errors'
import {chatBusy} from '@conciv/types/chat-busy'
import {useChat, type UseChatReturn} from '@tanstack/ai-solid'
import {makeEventListener} from '@solid-primitives/event-listener'
import {createScheduled, throttle} from '@solid-primitives/scheduled'
import {type Accessor, createMemo, createSignal, onCleanup} from 'solid-js'
import {type ApprovalAsk, pendingAsks} from '@conciv/types/permission-rows'
import type {ChatMessage, ToolCallPart} from '@conciv/types/chat-message-types'
import {StreamReconnectLimitError, type SubscribeConnectionAdapter} from '@tanstack/ai-client'
import {CHAT_HISTORY_PAGE_SIZE, type MessageHandoff, type PermissionReply} from '@conciv/types/chat-types'
import {
  isRunPhaseTerminal,
  messageReceivedEvent,
  type OutsideCall,
  type RunClockSource,
  type RunLifecycle,
} from '@conciv/types/chat-event-types'

export type Chat = UseChatReturn

const MESSAGES_FLUSH_MS = 16

export type CreateChatOptions = Parameters<typeof useChat>[0]

export type ChatSessionHydration = {
  messages: ChatMessage[]
  messageHarness: Record<string, string>
  lastRun: RunLifecycle | null
  activeRun?: {runId: string} | null
  page?: {truncated: false} | {truncated: true; cursor: string}
}

export type ChatSessionConnection = SubscribeConnectionAdapter & {
  refresh: (before?: string) => Promise<ChatSessionHydration>
  close: () => void
}

export type ChatSessionCallbacks = {
  onLifecycle: (lifecycle: RunLifecycle) => void
  onHydrated: (hydration: ChatSessionHydration) => void
  onRunError: () => void
  onRunEnded: (runId: string | undefined) => void
  onLiveAgain: () => void
  onOutsideCall: (call: OutsideCall) => void
  joinsRun: (runId: string) => Promise<boolean>
}

export type CreateChatSessionOptions = {
  sessionId: string
  connect: (callbacks: ChatSessionCallbacks) => ChatSessionConnection
  stop: (runIds: string[]) => Promise<unknown>
  decide: (approvalId: string, reply: PermissionReply) => Promise<void>
  onError?: (error: Error) => void
}

export type ChatSession = Omit<Chat, 'stop' | 'error'> & {
  error: Accessor<Error | undefined>
  handoff: MessageHandoff
  withdrawn: Accessor<boolean>
  stop: () => Promise<void>
  refresh: () => Promise<void>
  stopping: Accessor<boolean>
  stopped: Accessor<boolean>
  runSource: Accessor<RunClockSource | null>
  runError: Accessor<string | null>
  sessionRunning: Accessor<boolean>
  runInProgress: Accessor<boolean>
  loadFailed: Accessor<boolean>
  pendingApprovals: Accessor<ApprovalAsk[]>
  outsideCalls: Accessor<readonly OutsideCall[]>
  stopOutsideCall: (runId: string) => Promise<void>
  readHarness: (messageId: string) => string | undefined
  decide: (approvalId: string, reply: PermissionReply) => Promise<void>
}

type RunEndWaiter = {runIds: readonly string[]; resolve: () => void}

async function* endingWith<Chunk>(source: AsyncIterable<Chunk>, ended: () => void): AsyncGenerator<Chunk> {
  try {
    yield* source
  } finally {
    ended()
  }
}

function newerRun(current: RunClockSource | null, hydration: ChatSessionHydration): RunClockSource | null {
  const last = hydration.lastRun
  if (last === null) return current
  if (current !== null && current.lifecycle.startedAt > last.startedAt) return current
  if (settledAhead(current, last)) return current
  return {lifecycle: last, receivedAt: Date.now()}
}

function settledAhead(current: RunClockSource | null, last: RunLifecycle): boolean {
  if (current === null || current.lifecycle.runId !== last.runId) return false
  return isRunPhaseTerminal(current.lifecycle.phase) && !isRunPhaseTerminal(last.phase)
}

function runningHere(source: RunClockSource | null, runId: string): boolean {
  return source !== null && source.lifecycle.runId === runId && !isRunPhaseTerminal(source.lifecycle.phase)
}

function stoppedRun(current: RunClockSource | null): RunClockSource | null {
  if (current === null || isRunPhaseTerminal(current.lifecycle.phase)) return current
  const now = Date.now()
  return {
    lifecycle: {...current.lifecycle, phase: 'aborted', finishedAt: now, serverNow: now, error: null},
    receivedAt: now,
  }
}

type RunState =
  | {phase: 'known'; source: RunClockSource | null}
  | {phase: 'stop-queued'; source: RunClockSource | null; runId: string | null}
  | {phase: 'withdrawn'; source: RunClockSource | null; hidden: Error}

function heardRun(queued: string | null, next: RunClockSource | null): boolean {
  if (next === null) return false
  if (queued !== null && next.lifecycle.runId !== queued) return false
  return queued !== null || !isRunPhaseTerminal(next.lifecycle.phase)
}

function acknowledged(source: RunClockSource | null, localRunId: string | null): boolean {
  if (source === null) return false
  return !isRunPhaseTerminal(source.lifecycle.phase) || source.lifecycle.runId === localRunId
}

function beforeLastUser(messages: readonly ChatMessage[]): ChatMessage[] {
  const lastUser = messages.findLastIndex((message) => message.role === 'user')
  return lastUser === -1 ? [...messages] : messages.slice(0, lastUser)
}

function answered(messages: readonly ChatMessage[]): boolean {
  return messages
    .slice(beforeLastUser(messages).length + 1)
    .some((message) => message.role === 'assistant' && message.parts.length > 0)
}

function stitched(rendered: readonly ChatMessage[], window: readonly ChatMessage[]): ChatMessage[] {
  const cut = rendered.findIndex((message) => message.id === window[0]?.id)
  return cut === -1 ? [...window] : [...rendered.slice(0, cut), ...window]
}

function overlaps(rendered: readonly ChatMessage[], hydration: ChatSessionHydration): boolean {
  const start = hydration.messages[0]
  return start === undefined || rendered.some((message) => message.id === start.id)
}

function settledCall(part: ToolCallPart): boolean {
  return part.state === 'complete' || part.state === 'error' || part.output !== undefined
}

function cardStillRunning(messages: readonly ChatMessage[]): boolean {
  const parts = messages.flatMap((message) => (message.role === 'assistant' ? message.parts : []))
  const answeredIds = new Set(parts.flatMap((part) => (part.type === 'tool-result' ? [part.toolCallId] : [])))
  return parts.some((part) => part.type === 'tool-call' && !settledCall(part) && !answeredIds.has(part.id))
}

function keptOutsideCalls(calls: readonly OutsideCall[], call: OutsideCall): OutsideCall[] {
  const others = calls.filter((kept) => kept.callId !== call.callId)
  const running = others.filter((kept) => kept.phase === 'running')
  return call.phase === 'running' ? [...others, call] : [...running, call]
}

function asError(value: unknown): Error {
  return value instanceof Error ? value : clientErrors.FAILED({message: String(value)})
}

export function createChat(options: CreateChatOptions): Chat {
  return useChat(options)
}

export function createChatSession(options: CreateChatSessionOptions): ChatSession {
  const [run, setRun] = createSignal<RunState>({phase: 'known', source: null})
  const runSource = createMemo(() => run().source)
  const setRunSource = (update: (current: RunClockSource | null) => RunClockSource | null): void => {
    setRun((current) => ({...current, source: update(current.source)}))
  }
  const receive = (next: RunClockSource | null): void => {
    const current = run()
    if (next !== null && settledAhead(current.source, next.lifecycle)) return
    if (current.phase !== 'stop-queued' || next === current.source || !heardRun(current.runId, next)) {
      setRun({...current, source: next})
      return
    }
    setRun({phase: 'known', source: next})
    if (next !== null && !isRunPhaseTerminal(next.lifecycle.phase)) void stop()
  }
  const [served, setServed] = createStore<{
    harnesses: Record<string, string>
    historyError: Error | undefined
    outside: OutsideCall[]
  }>({
    harnesses: {},
    historyError: undefined,
    outside: [],
  })
  const latestHistory = async <Result>(load: Promise<Result>): Promise<Result> => {
    try {
      const hydration = await load
      setServed('historyError', undefined)
      return hydration
    } catch (cause) {
      const failure = asError(cause)
      setServed('historyError', failure)
      throw failure
    }
  }
  const runEnds = new Set<RunEndWaiter>()
  const runEnded = (runId?: string): void => {
    const waiting = [...runEnds].filter((waiter) => runId === undefined || waiter.runIds.includes(runId))
    waiting.forEach((waiter) => runEnds.delete(waiter))
    waiting.forEach((waiter) => waiter.resolve())
  }
  const connected = options.connect({
    onLifecycle: (lifecycle) => {
      receive({lifecycle, receivedAt: Date.now()})
      if (lifecycle.phase === 'aborted' && lifecycle.runId === chat.runId() && chat.isLoading()) chat.stop()
      if (isRunPhaseTerminal(lifecycle.phase) && cardStillRunning(chat.messages()))
        void refresh().catch((error: unknown) => options.onError?.(asError(error)))
      if (isRunPhaseTerminal(lifecycle.phase)) runEnded(lifecycle.runId)
    },
    onHydrated: (hydration) => {
      receive(newerRun(run().source, hydration))
      setServed('harnesses', hydration.messageHarness)
    },
    onRunEnded: runEnded,
    onRunError: () => {
      void refresh().catch((error: unknown) => options.onError?.(asError(error)))
    },
    onLiveAgain: () => {
      setServed('outside', (calls) => calls.filter((call) => call.phase !== 'running'))
      void refresh().catch((error: unknown) => options.onError?.(asError(error)))
    },
    onOutsideCall: (call) => setServed('outside', (calls) => keptOutsideCalls(calls, call)),
    joinsRun: (runId) =>
      joinedRun(runId).catch((error: unknown) => {
        options.onError?.(asError(error))
        return false
      }),
  })
  const transfer = createHandoff(options.sessionId, {
    refresh: connected.refresh,
    remove: (id) => chat.setMessages(chat.messages().filter((message) => message.id !== id)),
  })
  const hydrate = connected.hydrate
  const joinRun = connected.joinRun
  const connection: ChatSessionConnection = {
    ...connected,
    send: (messages, data, abortSignal, runContext) => {
      const id = messages.findLast((message) => message.role === 'user')?.id
      if (id) transfer.send(id, runContext.runId)
      return connected.send(messages, data, abortSignal, runContext).finally(() => runEnded(runContext.runId))
    },
    ...(joinRun === undefined
      ? {}
      : {joinRun: (runId, abortSignal) => endingWith(joinRun(runId, abortSignal), () => runEnded(runId))}),
    ...(hydrate === undefined
      ? {}
      : {
          hydrate: (threadId, hydrateOptions) =>
            hydrateOptions?.before === undefined
              ? latestHistory(hydrate(threadId, hydrateOptions))
              : hydrate(threadId, hydrateOptions),
        }),
  }
  const reaching = async (hydration: ChatSessionHydration): Promise<ChatMessage[]> => {
    if (overlaps(chat.messages(), hydration) || hydration.page?.truncated !== true) return hydration.messages
    const older = await connection.refresh(hydration.page.cursor)
    return [...(await reaching(older)), ...hydration.messages]
  }
  const latestWindow = async (): Promise<ChatMessage[]> => reaching(await connection.refresh())
  const shownIds = (): Set<string> => new Set(chat.messages().map((message) => message.id))
  const showWindow = (window: readonly ChatMessage[], shown: Set<string>): void => {
    const fetched = new Set(window.map((message) => message.id))
    const sending = chat.isLoading() ? chat.messages().findLast((message) => message.role === 'user')?.id : undefined
    const local = chat
      .messages()
      .filter((message) => !fetched.has(message.id) && (!shown.has(message.id) || message.id === sending))
    chat.setMessages(stitched(chat.messages(), [...window, ...local]))
  }
  const refresh = async (): Promise<void> => {
    const shown = shownIds()
    showWindow(await latestWindow(), shown)
  }
  const declinesRun = (runId: string): boolean => chat.isLoading() || chat.runId() === runId || loadFailed()
  const declinesKnownRun = (runId: string, known: boolean): boolean =>
    declinesRun(runId) || (known && !runningHere(runSource(), runId))
  const joinedRun = async (runId: string): Promise<boolean> => {
    const known = runSource()?.lifecycle.runId === runId
    if (declinesKnownRun(runId, known)) return false
    const shown = shownIds()
    const window = await latestWindow()
    if (declinesKnownRun(runId, known)) return false
    showWindow(window, shown)
    return true
  }
  let receivedRun: string | undefined
  const chat: Chat = useChat({
    threadId: options.sessionId,
    connection,
    persistence: true,
    history: {pageSize: CHAT_HISTORY_PAGE_SIZE},
    live: true,
    queue: 'queue',
    onCustomEvent: (name, value) => {
      const receipt = messageReceivedEvent.read(name, value)
      if (!receipt) return
      receivedRun = receipt.runId
      transfer.received(receipt)
    },
    onError: (error) => {
      const current = run()
      if (current.phase === 'stop-queued') setRun({phase: 'withdrawn', source: current.source, hidden: error})
      options.onError?.(error)
    },
  })
  onCleanup(() => {
    connection.close()
    runEnded()
  })
  const stopQueued = createMemo(() => {
    const current = run()
    return current.phase === 'stop-queued' && chatBusy(chat) && current.runId === chat.runId()
  })
  const stopping = createMemo(() => stopQueued() || runSource()?.lifecycle.phase === 'stopping')
  const stopped = createMemo(() => runSource()?.lifecycle.phase === 'aborted')
  const runError = createMemo(() => {
    const source = runSource()
    return source && source.lifecycle.phase === 'failed' ? source.lifecycle.error : null
  })
  const sessionRunning = createMemo(() => {
    const source = runSource()
    return source !== null && !isRunPhaseTerminal(source.lifecycle.phase)
  })
  const onlyOutside = createMemo(
    () => served.outside.some((call) => call.phase === 'running') && !chat.isLoading() && !sessionRunning(),
  )
  const status: Chat['status'] = () => (onlyOutside() ? 'ready' : chat.status())
  const sessionGenerating: Chat['sessionGenerating'] = () => !onlyOutside() && chat.sessionGenerating()
  const runInProgress = createMemo(() => !onlyOutside() && (chatBusy(chat) || sessionRunning()))
  const error = createMemo(() => {
    const current = run()
    const latest = chat.error()
    return current.phase === 'withdrawn' && current.hidden === latest ? undefined : latest
  })
  const loadFailed = createMemo(() => served.historyError !== undefined && chat.error() === served.historyError)
  const seenRunIds = (): string[] => {
    const source = runSource()
    const lifecycleRunIds = source && !isRunPhaseTerminal(source.lifecycle.phase) ? [source.lifecycle.runId] : []
    const localRunId = chat.runId()
    return localRunId === null ? lifecycleRunIds : [...lifecycleRunIds, localRunId]
  }
  const stopRun = async (): Promise<void> => {
    const runIds = seenRunIds()
    const running = runSource()
    const ended = chat.isLoading() ? new Promise<void>((resolve) => runEnds.add({runIds, resolve})) : Promise.resolve()
    const shownStopped = stoppedRun(running)
    setRunSource(() => shownStopped)
    chat.stop()
    try {
      await options.stop(runIds)
    } catch (cause) {
      setRunSource((current) => (current === shownStopped ? running : current))
      throw cause
    }
    await ended
    await refresh()
  }
  const queuesStop = (): boolean => chatBusy(chat) && !acknowledged(runSource(), chat.runId())
  const stop = async (): Promise<void> => {
    if (stopQueued()) return
    if (queuesStop()) {
      const runId = chat.runId()
      setRun((current) => ({phase: 'stop-queued', source: current.source, runId}))
      if (runId === null) return
      await options.stop([runId]).catch((cause: unknown) => options.onError?.(asError(cause)))
      return
    }
    await stopRun().catch((cause: unknown) => options.onError?.(asError(cause)))
  }
  const withdrawn = createMemo(() => {
    const current = run()
    return current.phase === 'withdrawn' && current.hidden === chat.error()
  })
  const lastLocalRunId = createMemo<string | null>((previous) => chat.runId() ?? previous, null)
  const neverLeft = (before: RunState, errorBefore: Error | undefined): Error | undefined => {
    if (receivedRun === lastLocalRunId()) return undefined
    if (run() !== before && withdrawn()) return clientErrors.MESSAGE_WITHDRAWN()
    const refused = chat.error()
    if (refused === undefined || refused === errorBefore || answered(chat.messages())) return undefined
    if (refused instanceof StreamReconnectLimitError) return refused
    if (runSource()?.lifecycle.runId === lastLocalRunId()) return undefined
    return refused
  }
  const sendMessage: Chat['sendMessage'] = async (...args) => {
    const id = transfer.ready()
    const before = run()
    const errorBefore = chat.error()
    try {
      await chat.sendMessage(...args)
    } catch (cause) {
      if (id) await transfer.settled(id)
      throw cause
    }
    if (id) {
      if (await transfer.settled(id)) throw chat.error() ?? clientErrors.MESSAGE_WITHDRAWN()
      return
    }
    const failure = neverLeft(before, errorBefore)
    if (failure === undefined) return
    chat.setMessages(beforeLastUser(chat.messages()))
    throw failure
  }
  const flushed = createScheduled((flush) => {
    const throttled = throttle(flush, MESSAGES_FLUSH_MS)
    makeEventListener(document, 'visibilitychange', () => {
      if (document.hidden) return
      throttled.clear()
      flush()
    })
    return throttled
  })
  const messages = createMemo<ReturnType<Chat['messages']>>((shown) => {
    const latest = chat.messages()
    return !chatBusy(chat) || flushed() ? latest : shown
  }, chat.messages())
  const pendingApprovals = createMemo(() => pendingAsks(messages()))
  return {
    ...chat,
    handoff: transfer.handoff,
    status,
    sessionGenerating,
    messages,
    sendMessage,
    error,
    withdrawn,
    stop,
    refresh,
    stopping,
    stopped,
    runSource,
    runError,
    sessionRunning,
    runInProgress,
    loadFailed,
    pendingApprovals,
    outsideCalls: () => served.outside,
    stopOutsideCall: (runId) => options.stop([runId]).then(() => undefined),
    readHarness: (messageId) => served.harnesses[messageId],
    decide: options.decide,
  }
}
