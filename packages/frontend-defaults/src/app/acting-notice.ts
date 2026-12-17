import {createMemo, mapArray, onCleanup, type Accessor} from 'solid-js'
import {createStore, type SetStoreFunction} from 'solid-js/store'
import {createKeyed} from '@conciv/frontend-plugin-api'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {useQueryClient, type ConcivClient} from '@conciv/client'
import type {BrowserTabId} from '@conciv/types/chat-types'
import type {Log} from 'evlog'
import {useHubConnections} from '../composer/hub-connections.js'
import {AgentIcon} from '../lib/agent-icon.js'
import {useBrowserTab} from '../runtime/browser-tab/browser-tab-provider.js'
import {useAttention, useNotices, useReportFailure} from '../shell/notice-context.js'
import type {NoticeStore} from '../shell/notices.js'
import type {Attention} from './attention.js'
import {useEngine, usePluginClient, useRpc} from './engine-provider.js'

type ActingInput = {
  readonly active: Accessor<string | null>
  readonly panelOpen: Accessor<boolean>
  readonly open: (sessionId: string) => Promise<void>
}

type ActingNotice = ActingInput & {
  readonly client: ConcivClient
  readonly tab: BrowserTabId
  readonly title: (sessionId: string) => string | undefined
  readonly agentName: (harnessId: string) => string
  readonly stop: (sessionId: string, runIds: string[]) => Promise<unknown>
  readonly notices: NoticeStore
  readonly reportFailure: (message: string, error: unknown) => void
  readonly attention: Attention
  readonly log: Log
}

type ActingSessions = Partial<Record<string, {readonly runIds: readonly string[]; readonly harnessId: string | null}>>

type ActingRun = {acting: ActingSessions; setActing: SetStoreFunction<ActingSessions>; signal: AbortSignal}

const UNNAMED_AGENT = 'An agent'
const OPEN_FAILED = 'Couldn’t open that chat. Try again.'
const STOP_FAILED = 'Couldn’t stop that agent. Try again.'

function actingRuns(runIds: readonly string[], runId: string, phase: 'started' | 'ended'): readonly string[] {
  if (phase === 'started') return [...runIds, runId]
  const index = runIds.indexOf(runId)
  return index === -1 ? runIds : [...runIds.slice(0, index), ...runIds.slice(index + 1)]
}

function showActing(input: ActingNotice, session: {readonly id: string; readonly acting: ActingSessions}): void {
  const key = `acting:${session.id}`
  const harnessId = session.acting[session.id]?.harnessId
  const name = (harnessId ? input.agentName(harnessId) : undefined) ?? input.title(session.id) ?? UNNAMED_AGENT
  const title = `${name} is acting on this page`
  createKeyed(
    () => !(input.panelOpen() && input.active() === session.id),
    () => {
      input.notices.notify(title, {
        key,
        persist: true,
        icon: harnessId ? () => AgentIcon({harnessId}) : undefined,
        actions: [
          {
            label: 'Open',
            run: () => void input.open(session.id).catch((error) => input.reportFailure(OPEN_FAILED, error)),
          },
          {
            label: 'Stop',
            run: () =>
              void input
                .stop(session.id, [...(session.acting[session.id]?.runIds ?? [])])
                .catch((error) => input.reportFailure(STOP_FAILED, error)),
          },
        ],
      })
      onCleanup(() => input.notices.remove(key))
    },
  )
  createKeyed(
    () => !input.panelOpen(),
    () => {
      input.attention.notify({id: key, title, sessionId: session.id, until: 'settled'})
      onCleanup(() => input.attention.clear(key))
    },
  )
}

async function noticeActing(input: ActingNotice, run: ActingRun): Promise<void> {
  try {
    for await (const event of input.client.event.subscribe({types: ['tab.acting'], signal: run.signal})) {
      if (run.signal.aborted) return
      if (event.type !== 'tab.acting' || event.data.tabId !== input.tab) continue
      const {sessionID, client, phase, runId} = event.data
      const runIds = actingRuns(run.acting[sessionID]?.runIds ?? [], runId, phase)
      run.setActing(sessionID, runIds.length > 0 ? {runIds, harnessId: client} : undefined)
    }
  } catch (error) {
    if (!run.signal.aborted)
      input.log.error({message: 'stopped reading agents acting on this page', action: 'acting', error})
  }
}

export function followActingNotice(input: ActingInput): void {
  const queryClient = useQueryClient()
  const {client: rpc, utils} = useRpc()
  const notice: ActingNotice = {
    ...input,
    client: usePluginClient(),
    tab: useBrowserTab().tab,
    agentName: useHubConnections().readAgentName,
    title: (sessionId) => queryClient.getQueryData(utils.sessions.get.queryKey({input: {sessionId}}))?.title,
    stop: (sessionId, runIds) => rpc.chat.stop({sessionId, runIds}),
    notices: useNotices(),
    reportFailure: useReportFailure(),
    attention: useAttention(),
    log: useLog(),
  }
  createKeyed(useEngine().engine, () => {
    const [acting, setActing] = createStore<ActingSessions>({})
    const subscription = new AbortController()
    onCleanup(() => subscription.abort())
    void noticeActing(notice, {acting, setActing, signal: subscription.signal})
    return createMemo(
      mapArray(
        () => Object.keys(acting),
        (id) => showActing(notice, {id, acting}),
      ),
    )
  })
}
