import {useLog} from '@conciv/frontend-plugin-api/host'
import {createMemo, createRoot, on, onCleanup, untrack, type Accessor} from 'solid-js'
import {difference, partition, uniq} from 'es-toolkit'
import {type QueryClient, useChatSession, type ChatSession} from '@conciv/client'
import {createStore} from 'solid-js/store'
import type {EngineConnection, EngineClient} from '@conciv/client'
import {isRunPhaseTerminal, type RunLifecycle} from '@conciv/types/chat-event-types'
import type {ApprovalAsk} from '@conciv/types/permission-rows'
import type {QueuedMessage} from '@conciv/types/chat-message-types'
import {useEngine} from './engine-provider.js'
import {useSessions} from './sessions-provider.js'
import {putBackInDraft, returnQueueToDraft, type QueueOwner} from '../pane/pane-attachments.js'
import {useDrafts} from './drafts-provider.js'
import {withReturned, type ReturnedDraft} from './draft-edits.js'
import {becameTrusted} from './engine-login.js'
import type {ConcivTimings} from './platform.js'
import {widgetErrors} from '@conciv/errors'
import type {SessionRun} from '@conciv/frontend-plugin-api'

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

export type LiveSessions = {
  activityIn: (sessionId: string | null) => PaneActivity
  runLive: (sessionId: string) => boolean
  outsideLive: (sessionId: string) => boolean
  asksIn: (sessionId: string | null) => readonly ApprovalAsk[]
  open: (sessionId: Accessor<string>) => Accessor<ChatSession>
  reopen: (sessionId: string) => void
  stop: (sessionId: string) => void
  returnQueue: (sessionId: string, owner: QueueOwner) => void
  returnSteered: (sessionId: string, owner: QueueOwner, item: QueuedMessage) => void
}

type LiveSessionsDeps = {
  active: Accessor<string | null>
  rpc: EngineClient
  connection: Accessor<EngineConnection | undefined>
  generation: Accessor<number>
  queryClient: QueryClient
  announce: (message: string) => void
  timings?: ConcivTimings
}

type LiveChat = {sessionId: string; chat: Accessor<ChatSession>; dispose: () => void}

type RunWatch = {live: string | null; settled: string | null}

const IDLE_RUN: RunWatch = {live: null, settled: null}

function clientWorking(chat: ChatSession): boolean {
  const status = chat.status()
  if (status === 'submitted' || status === 'streaming') return true
  return status === 'ready' && untrack(chat.queue).length > 0
}

export function makeLiveSessions(deps: LiveSessionsDeps): LiveSessions {
  const log = useLog()
  const {utils} = useEngine()
  const sessions = useSessions()
  const drafts = useDrafts()
  const returnTo =
    (sessionId: string, place: 'first' | 'last') =>
    (returned: ReturnedDraft): void =>
      drafts.of(sessionId).set((draft) => withReturned(draft, returned, place))
  const [state, setState] = createStore<{
    openers: Accessor<string>[]
    runs: Record<string, RunWatch>
    retired: Record<string, ChatSession>
  }>({
    openers: [],
    runs: {},
    retired: {},
  })
  const opened = createMemo(() => state.openers.map((sessionId) => sessionId()))
  const watched = createMemo(() =>
    Object.entries(state.runs).flatMap(([sessionId, run]) => (run.live === null ? [] : [sessionId])),
  )
  const wanted = createMemo(() => {
    const active = deps.active()
    return uniq([...opened(), ...watched(), ...(active === null ? [] : [active])])
  })

  const readRun = (sessionId: string): RunWatch => state.runs[sessionId] ?? IDLE_RUN

  const retire = (sessionId: string, chat: ChatSession): void => setState('retired', {[sessionId]: chat})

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
    void deps.queryClient.invalidateQueries({queryKey: utils.markers.list.key({input: {sessionId}})})
    if (lifecycle.phase === 'completed') deps.announce('conciv replied.')
  }

  const hydrated = (sessionId: string, lastRun: RunLifecycle | null) => {
    if (lastRun === null) return
    if (!isRunPhaseTerminal(lastRun.phase)) return start(sessionId, lastRun)
    if (lastRun.runId === readRun(sessionId).live) finish(sessionId, lastRun, false)
  }

  const returnQueue = (sessionId: string, owner: QueueOwner): void =>
    returnQueueToDraft(owner, returnTo(sessionId, 'last'))

  const liveChat = (sessionId: string, dispose: () => void): LiveChat => {
    const chat = createMemo(
      on([deps.generation, deps.connection, () => state.retired[sessionId]], ([, connection, retired]) =>
        openChat(sessionId, connection, retired !== undefined),
      ),
    )
    return {sessionId, chat, dispose}
  }

  const openChat = (sessionId: string, connection: EngineConnection | undefined, reopened: boolean): ChatSession => {
    const session = useChatSession({
      rpc: deps.rpc,
      sessionId,
      onError: () => {
        if (reopened && session.loadFailed()) deps.announce('conciv could not load this conversation. Try again.')
        returnQueue(sessionId, session)
      },
      connection: {
        onHydrated: (hydration) => hydrated(sessionId, hydration.lastRun),
        onLifecycle: (lifecycle) =>
          isRunPhaseTerminal(lifecycle.phase)
            ? finish(
                sessionId,
                lifecycle,
                untrack(() => clientWorking(session)),
              )
            : start(sessionId, lifecycle),
      },
    })
    const stopTrust =
      connection?.trust.subscribe((status, previous) => {
        if (!becameTrusted(status, previous)) return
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
    for (const entry of dropped) entry.dispose()
    const added = difference(
      ids,
      kept.map((entry) => entry.sessionId),
    ).map((sessionId) => createRoot((dispose) => liveChat(sessionId, dispose)))
    return [...kept, ...added]
  }, [])
  onCleanup(() => {
    for (const entry of untrack(chats)) entry.dispose()
  })
  const findChat = (sessionId: string | null) => chats().find((entry) => entry.sessionId === sessionId)

  return {
    returnQueue,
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
    returnSteered(sessionId, owner, item) {
      if (owner.queue().some((queued) => queued.id === item.id)) return
      putBackInDraft([item], returnTo(sessionId, 'first'))
    },
  }
}
