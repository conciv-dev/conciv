import {useLog} from '@conciv/frontend-plugin-api/host'
import {createMemo, createRoot, on, onCleanup, untrack, type Accessor} from 'solid-js'
import {difference, partition, uniq} from 'es-toolkit'
import {useChatSession, useQueryClient, type ChatSession} from '@conciv/client'
import {createStore, unwrap} from 'solid-js/store'
import {useRouter} from '@tanstack/solid-router'
import type {EngineConnection} from '@conciv/client'
import {isRunPhaseTerminal, type RunLifecycle} from '@conciv/types/chat-event-types'
import type {ApprovalAsk} from '@conciv/types/permission-rows'
import type {QueuedMessage} from '@conciv/types/chat-message-types'
import {useEngine, useRpc} from './engine-provider.js'
import {useSessions} from './sessions-provider.js'
import {putBackInDraft, returnQueueToDraft, type DraftSink, type QueueOwner} from '../pane/pane-attachments.js'
import {
  appendDraft,
  draftCacheSink,
  makeDraftWriteChain,
  prependDraft,
  usePaneDrafts,
  type DraftWriteChain,
} from '../pane/draft-storage.js'
import {useAnnounce, useNotices} from '../shell/notice-context.js'
import {useRoutedSessions} from '../lib/routed-sessions.js'
import {createSimpleContext} from './simple-context.js'
import {widgetErrors} from '@conciv/errors'
import type {SessionRun} from '@conciv/frontend-plugin-api'
import {useWidgetAddress} from '../lib/navigate.js'

type PaneActivity = 'unmounted' | 'idle' | 'running'

export function createSessionRun(
  sessions: Pick<LiveSessions, 'runLive' | 'outsideLive' | 'stop'>,
  id: string,
): SessionRun {
  return Object.freeze({
    status: () => (sessions.runLive(id) ? 'running' : 'idle'),
    outside: () => (sessions.outsideLive(id) ? 'running' : 'idle'),
    interrupt() {
      const interrupted = untrack(() => sessions.runLive(id))

      if (interrupted) sessions.stop(id)

      return Promise.resolve({interrupted})
    },
  })
}

export type PaneDraftSinks = {queue: DraftSink; steered: DraftSink}

export type LiveSessions = {
  activityIn: (sessionId: string | undefined) => PaneActivity
  runLive: (sessionId: string) => boolean
  outsideLive: (sessionId: string) => boolean
  asksIn: (sessionId: string | undefined) => readonly ApprovalAsk[]
  open: (sessionId: Accessor<string>) => Accessor<ChatSession>
  reopen: (sessionId: string) => void
  stop: (sessionId: string) => void
  receiveDraftReturns: (sessionId: string, sinks: PaneDraftSinks) => void
  returnSteered: (sessionId: string, owner: QueueOwner, item: QueuedMessage) => void
  keepDraft: DraftWriteChain
}

const DRAFT_RETURN_FAILED = 'The queued message could not be put back in its draft.'

type LiveChat = {sessionId: string; chat: Accessor<ChatSession>; dispose: () => void}

type RunWatch = {live: string | null; settled: string | null}

const IDLE_RUN: RunWatch = {live: null, settled: null}

function clientWorking(chat: ChatSession): boolean {
  const status = chat.status()
  if (status === 'submitted' || status === 'streaming') return true
  return status === 'ready' && untrack(chat.queue).length > 0
}

function makeLiveSessions(): LiveSessions {
  const log = useLog()
  const {client: rpc, utils} = useRpc()
  const {engine} = useEngine()
  const connection = () => engine()?.connection
  const queryClient = useQueryClient()
  const announce = useAnnounce()
  const notices = useNotices()
  const route = useRoutedSessions()
  const sessions = useSessions()
  const paneDrafts = usePaneDrafts()
  const keepDraft = makeDraftWriteChain()
  const notifyReturnFailed = () => notices.notify(DRAFT_RETURN_FAILED, {tone: 'danger'})
  const router = useRouter()
  const {navigate} = useWidgetAddress('sessions')
  const [state, setState] = createStore<{
    openers: Accessor<string>[]
    runs: Record<string, RunWatch>
    retired: Record<string, ChatSession>
    paneDraftSinks: Partial<Record<string, PaneDraftSinks>>
  }>({
    openers: [],
    runs: {},
    retired: {},
    paneDraftSinks: {},
  })
  const opened = createMemo(() => state.openers.map((sessionId) => sessionId()))
  const watched = createMemo(() =>
    Object.entries(state.runs).flatMap(([sessionId, run]) => (run.live === null ? [] : [sessionId])),
  )
  const wanted = createMemo(() => {
    const active = route().routed
    return uniq([...opened(), ...watched(), ...(active === undefined ? [] : [active])])
  })

  const readRun = (sessionId: string): RunWatch => state.runs[sessionId] ?? IDLE_RUN

  const retire = (sessionId: string, chat: ChatSession): void => setState('retired', {[sessionId]: chat})

  const leaveNewChat = (sessionId: string): void => {
    if (router.state.location.search.new !== sessionId) return
    navigate({to: '.', search: (prev) => ({...prev, new: undefined}), replace: true})
  }

  const start = (sessionId: string, lifecycle: RunLifecycle) => {
    const run = readRun(sessionId)
    if (lifecycle.runId === run.live || lifecycle.runId === run.settled) return
    setState('runs', sessionId, {live: lifecycle.runId, settled: run.settled})
  }

  const finish = (sessionId: string, lifecycle: RunLifecycle, sentHere: boolean) => {
    const run = readRun(sessionId)
    if (lifecycle.runId === run.settled || !(lifecycle.runId === run.live || sentHere)) return
    setState('runs', sessionId, {live: null, settled: lifecycle.runId})
    void sessions.refresh(sessionId)
    void queryClient.invalidateQueries({queryKey: utils.markers.list.key({input: {sessionId}})})
    if (lifecycle.phase === 'completed') announce('conciv replied.')
  }

  const hydrated = (sessionId: string, lastRun: RunLifecycle | null) => {
    if (lastRun === null) return
    if (!isRunPhaseTerminal(lastRun.phase)) return start(sessionId, lastRun)
    if (lastRun.runId === readRun(sessionId).live) finish(sessionId, lastRun, false)
  }

  const returnLostQueue = (sessionId: string, session: ChatSession): void => {
    returnQueueToDraft(
      session,
      state.paneDraftSinks[sessionId]?.queue ??
        draftCacheSink(keepDraft, paneDrafts, sessionId, appendDraft, notifyReturnFailed),
    )
  }

  const liveChat = (sessionId: string, dispose: () => void): LiveChat => {
    const chat = createMemo(
      on([connection, () => state.retired[sessionId]], ([current, retired]) =>
        openChat(sessionId, current, retired !== undefined),
      ),
    )
    return {sessionId, chat, dispose}
  }

  const openChat = (sessionId: string, current: EngineConnection | undefined, reopened: boolean): ChatSession => {
    const session = useChatSession({
      rpc,
      sessionId,
      onError: () => {
        if (reopened && session.loadFailed()) announce('conciv could not load this conversation. Try again.')
        returnLostQueue(sessionId, session)
      },
      connection: {
        onHydrated: (hydration) => hydrated(sessionId, hydration.lastRun),
        onLifecycle: (lifecycle) => {
          leaveNewChat(sessionId)
          if (isRunPhaseTerminal(lifecycle.phase))
            finish(
              sessionId,
              lifecycle,
              untrack(() => clientWorking(session)),
            )
          else start(sessionId, lifecycle)
        },
      },
    })
    const stopTrust =
      current?.trust.subscribe((status, previous) => {
        if (status !== 'trusted' || previous === 'trusted') return
        if (session.loadFailed()) return retire(sessionId, session)
        session
          .refresh()
          .catch((error: unknown) =>
            log.error({message: 're-hydrating the chat failed', action: 'sessions', sessionId, error}),
          )
      }) ?? (() => {})
    onCleanup(() => {
      stopTrust()
      if (untrack(session.runInProgress)) void sessions.refresh(sessionId)
    })
    return session
  }

  const chats = createMemo<LiveChat[]>((previous) => {
    const ids = wanted()
    const [kept, dropped] = partition(previous, (entry) => ids.includes(entry.sessionId) || clientWorking(entry.chat()))
    if (dropped.length > 0)
      queueMicrotask(() => {
        for (const entry of dropped) entry.dispose()
      })
    const added = difference(
      ids,
      kept.map((entry) => entry.sessionId),
    ).map((sessionId) => createRoot((dispose) => liveChat(sessionId, dispose)))
    return [...kept, ...added]
  }, [])
  onCleanup(() => {
    for (const entry of untrack(chats)) entry.dispose()
  })
  const findChat = (sessionId: string | undefined) => chats().find((entry) => entry.sessionId === sessionId)

  return {
    keepDraft,
    runLive: (sessionId) => readRun(sessionId).live !== null,
    outsideLive: (sessionId) =>
      findChat(sessionId)
        ?.chat()
        .outsideCalls()
        .some((call) => call.phase === 'running') ?? false,
    activityIn(sessionId) {
      const entry = findChat(sessionId)
      if (!entry) return 'unmounted'
      return entry.chat().runInProgress() ? 'running' : 'idle'
    },
    asksIn(sessionId) {
      return findChat(sessionId)?.chat().pendingApprovals() ?? []
    },
    open(sessionId) {
      setState('openers', (list) => [...list, sessionId])
      onCleanup(() => setState('openers', (list) => list.filter((entry) => entry !== sessionId)))
      return () => {
        const entry = findChat(sessionId())
        if (!entry) throw widgetErrors.NO_LIVE_CHAT({sessionId: sessionId()})
        return entry.chat()
      }
    },
    reopen(sessionId) {
      const entry = findChat(sessionId)
      if (entry) retire(sessionId, entry.chat())
    },
    stop(sessionId) {
      void findChat(sessionId)?.chat().stop()
    },
    receiveDraftReturns(sessionId, sinks) {
      setState('paneDraftSinks', sessionId, () => sinks)
      onCleanup(() =>
        setState('paneDraftSinks', sessionId, (current: PaneDraftSinks | undefined) =>
          current !== undefined && unwrap(current) === sinks ? undefined : current,
        ),
      )
    },
    returnSteered(sessionId, owner, item) {
      if (owner.queue().some((queued) => queued.id === item.id)) return
      putBackInDraft(
        [item],
        state.paneDraftSinks[sessionId]?.steered ??
          draftCacheSink(keepDraft, paneDrafts, sessionId, prependDraft, notifyReturnFailed),
      )
    },
  }
}

export const {use: useLiveSessions, provider: LiveSessionsProvider} = createSimpleContext({
  name: 'LiveSessions',
  init: makeLiveSessions,
})

export function usePaneChat(sessionId: Accessor<string>): Accessor<ChatSession> {
  return useLiveSessions().open(sessionId)
}
