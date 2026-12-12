import {useLog} from '@conciv/frontend-plugin-api/host'
import {createMemo, createRoot, on, onCleanup, untrack, type Accessor, type JSX} from 'solid-js'
import {getRouteApi} from '@tanstack/solid-router'
import {difference, partition, uniq} from 'es-toolkit'
import {useChatSession, useQuery, type ChatSession, type ConcivClient, type QueryClient} from '@conciv/client'
import {createStore, unwrap} from 'solid-js/store'
import type {EngineConnection} from '@conciv/client'
import {isRunPhaseTerminal, type RunLifecycle} from '@conciv/types/chat-event-types'
import type {ApprovalAsk} from '@conciv/types/permission-rows'
import type {QueuedMessage} from '@conciv/types/chat-message-types'
import type {AppData} from '../data/app-data.js'
import {putBackInDraft, returnQueueToDraft, type DraftSink, type QueueOwner} from '../pane/pane-attachments.js'
import {
  appendDraft,
  draftCacheSink,
  makeDraftWriteChain,
  prependDraft,
  type DraftWriteChain,
} from '../pane/draft-storage.js'
import {becameTrusted} from './engine-login.js'
import {useNotices} from '../shell/notice-context.js'
import {SessionsContext, useAnnounce, useAppData, useAppQueryClient, useEngine} from './context.js'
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

export type PaneDraftSinks = {queue: DraftSink; steered: DraftSink}

export type LiveSessions = {
  activityIn: (sessionId: string | null) => PaneActivity
  runLive: (sessionId: string) => boolean
  outsideLive: (sessionId: string) => boolean
  asksIn: (sessionId: string | null) => readonly ApprovalAsk[]
  open: (sessionId: Accessor<string>) => Accessor<ChatSession>
  reopen: (sessionId: string) => void
  stop: (sessionId: string) => void
  receiveDraftReturns: (sessionId: string, sinks: PaneDraftSinks) => void
  returnSteered: (sessionId: string, owner: QueueOwner, item: QueuedMessage) => void
  keepDraft: DraftWriteChain
}

export type WarmSession = {
  sessionId: () => string | undefined
}

export type Sessions = {
  liveSessions: LiveSessions
  warmSession: WarmSession
  activeSession: Accessor<string | null>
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

function makeLiveSessions(active: Accessor<string | null>): LiveSessions {
  const log = useLog()
  const engine = useEngine()
  const appData = useAppData()
  const queryClient = useAppQueryClient()
  const announce = useAnnounce()
  const {notify} = useNotices()
  const keepDraft = makeDraftWriteChain()
  const notifyReturnFailed = () => notify(DRAFT_RETURN_FAILED, {tone: 'danger'})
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
    const current = active()
    return uniq([...opened(), ...watched(), ...(current === null ? [] : [current])])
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
    void appData.invalidateSession(sessionId)
    void queryClient.invalidateQueries({queryKey: appData.utils.markers.list.key({input: {sessionId}})})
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
        draftCacheSink(keepDraft, appData, sessionId, appendDraft, notifyReturnFailed),
    )
  }

  const liveChat = (sessionId: string, dispose: () => void): LiveChat => {
    const chat = createMemo(
      on([engine.connectionGeneration, engine.connection, () => state.retired[sessionId]], ([, connection, retired]) =>
        openChat(sessionId, connection, retired !== undefined),
      ),
    )
    return {sessionId, chat, dispose}
  }

  const openChat = (sessionId: string, connection: EngineConnection | undefined, reopened: boolean): ChatSession => {
    const session = useChatSession({
      rpc: engine.rpc,
      sessionId,
      onError: () => {
        if (reopened && session.loadFailed()) announce('conciv could not load this conversation. Try again.')
        returnLostQueue(sessionId, session)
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
      if (untrack(session.runInProgress)) void appData.invalidateSession(sessionId)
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
          draftCacheSink(keepDraft, appData, sessionId, prependDraft, notifyReturnFailed),
      )
    },
  }
}

function newestListQuery(data: AppData) {
  return {...data.utils.sessions.list.queryOptions({input: {limit: 1}}), networkMode: 'always' as const, retry: false}
}

function newestResolveQuery(data: AppData, id: string | undefined) {
  return {...data.utils.sessions.resolve.queryOptions({input: {id}}), networkMode: 'always' as const, retry: false}
}

function createWarmSession(): WarmSession {
  const data = useAppData()
  const {connected} = useEngine()
  const queryClient = useAppQueryClient()
  const client = (): QueryClient => queryClient
  const newest = useQuery(() => ({...newestListQuery(data), enabled: connected()}), client)
  const warmInput = createMemo<{id: string | undefined} | undefined>((settled) =>
    newest.isSuccess ? (settled ?? {id: newest.data.sessions[0]?.id}) : undefined,
  )
  const resolved = useQuery(
    () => ({...newestResolveQuery(data, warmInput()?.id), enabled: connected() && warmInput() !== undefined}),
    client,
  )
  return {sessionId: () => (connected() && resolved.isSuccess ? resolved.data.sessionId : undefined)}
}

export async function newestSessionId(queryClient: QueryClient, data: AppData): Promise<string> {
  const newest = await queryClient.fetchQuery({...newestListQuery(data), staleTime: 0})
  const resolved = await queryClient.ensureQueryData(newestResolveQuery(data, newest.sessions[0]?.id))
  return resolved.sessionId
}

function createActiveSession(warm: () => string | undefined): Accessor<string | null> {
  const engine = useEngine()
  const panelParams = getRouteApi('/panel/_authed/$sessionId').useParams({shouldThrow: false})
  const pipParams = getRouteApi('/pip/$sessionId').useParams({shouldThrow: false})
  const quickSearch = getRouteApi('/quick').useSearch({shouldThrow: false})
  const sessionFromRoute = (): string | null => {
    const panel = panelParams()
    if (panel) return panel.sessionId
    const pip = pipParams()
    if (pip) return pip.sessionId
    const quick = quickSearch()
    if (!quick) return null
    return quick.panes[Math.min(quick.focus, quick.panes.length - 1)] ?? null
  }
  const sessionThisConnection = createMemo(
    on(engine.connectionGeneration, () =>
      createMemo<string | null>((previous) => sessionFromRoute() ?? previous ?? warm() ?? null, null),
    ),
  )
  const activeSession = (): string | null => sessionThisConnection()()
  engine.bindActiveSession(activeSession)
  return activeSession
}

async function readDeletedSessions(client: ConcivClient, signal: AbortSignal, forget: (id: string) => void) {
  for await (const event of client.event.subscribe({signal})) {
    if (event.type === 'session.deleted') forget(event.data.sessionID)
  }
}

async function readIndexChanges(client: ConcivClient, signal: AbortSignal, refreshSearch: () => void) {
  let last: number | undefined
  for await (const {version} of await client.sessions.changes(undefined, {signal})) {
    if (last !== undefined && version !== last) refreshSearch()
    last = version
  }
}

function followEngineSessions(): Accessor<boolean> {
  const log = useLog()
  const engine = useEngine()
  const data = useAppData()
  const queryClient = useAppQueryClient()
  const reading = new AbortController()
  onCleanup(() => reading.abort())
  const logUnlessAborted = (message: string) => (error: unknown) => {
    if (!reading.signal.aborted) log.error({message, action: 'sessions', error})
  }
  const refreshSearch = () => void queryClient.invalidateQueries({queryKey: data.utils.sessions.search.key()})
  return createMemo((started: boolean) => {
    if (started || engine.apiBase() === '') return started
    untrack(() => {
      readDeletedSessions(data.client, reading.signal, data.forgetDeletedSession).catch(
        logUnlessAborted('[conciv] stopped reading session deletions'),
      )
      readIndexChanges(data.client, reading.signal, refreshSearch).catch(
        logUnlessAborted('[conciv] stopped following the session search index'),
      )
    })
    return true
  }, false)
}

export function SessionsProvider(props: {children: JSX.Element}): JSX.Element {
  const warmSession = createWarmSession()
  const activeSession = createActiveSession(warmSession.sessionId)
  const liveSessions = makeLiveSessions(activeSession)
  followEngineSessions()
  return (
    <SessionsContext.Provider value={{liveSessions, warmSession, activeSession}}>
      {props.children}
    </SessionsContext.Provider>
  )
}
