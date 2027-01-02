import type {Attention} from './attention.js'
import {AgentIcon} from '../lib/agent-icon.js'
import type {NoticeStore} from '../shell/notices.js'
import {useEngine, useRpc} from './engine-provider.js'
import {createKeyed} from '@conciv/frontend-plugin-api'
import type {BrowserTabId} from '@conciv/types/chat-types'
import {useQuery, useQueryClient} from '@conciv/client/solid'
import {useHubConnections} from '../composer/hub-connections.js'
import {type Accessor, createMemo, mapArray, onCleanup} from 'solid-js'
import type {BrowserTabActing} from '@conciv/protocol/schema/browser-tab'
import {useBrowserTab} from '../runtime/browser-tab/browser-tab-provider.js'
import {useAttention, useNotices, useReportFailure} from '../shell/notice-context.js'

type ActingInput = {
  readonly active: Accessor<string | undefined>
  readonly panelOpen: Accessor<boolean>
  readonly open: (sessionId: string) => Promise<void>
}

type ActingNotice = ActingInput & {
  readonly tab: BrowserTabId
  readonly title: (sessionId: string) => string | undefined
  readonly agentName: (harnessId: string) => string
  readonly stop: (sessionId: string) => Promise<unknown>
  readonly notices: NoticeStore
  readonly reportFailure: (message: string, error: unknown) => void
  readonly attention: Attention
}

const UNNAMED_AGENT = 'An agent'
const OPEN_FAILED = 'Couldn’t open that chat. Try again.'
const STOP_FAILED = 'Couldn’t stop that agent. Try again.'

function showActing(input: ActingNotice, session: BrowserTabActing): void {
  const key = `acting:${session.sessionId}`
  const harnessId = session.client
  const name = (harnessId ? input.agentName(harnessId) : undefined) ?? input.title(session.sessionId) ?? UNNAMED_AGENT
  const title = `${name} is acting on this page`
  createKeyed(
    () => !(input.panelOpen() && input.active() === session.sessionId),
    () => {
      input.notices.notify(title, {
        key,
        persist: true,
        icon: harnessId ? () => AgentIcon({harnessId}) : undefined,
        actions: [
          {
            label: 'Open',
            run: () => void input.open(session.sessionId).catch((error) => input.reportFailure(OPEN_FAILED, error)),
          },
          {
            label: 'Stop',
            run: () => void input.stop(session.sessionId).catch((error) => input.reportFailure(STOP_FAILED, error)),
          },
        ],
      })
      onCleanup(() => input.notices.remove(key))
    },
  )
  createKeyed(
    () => !input.panelOpen(),
    () => {
      input.attention.notify({id: key, title, sessionId: session.sessionId, until: 'settled'})
      onCleanup(() => input.attention.clear(key))
    },
  )
}

export function followActingNotice(input: ActingInput): void {
  const queryClient = useQueryClient()
  const {client: rpc, utils} = useRpc()
  const notice: ActingNotice = {
    ...input,
    tab: useBrowserTab().tab,
    agentName: useHubConnections().readAgentName,
    title: (sessionId) => queryClient.getQueryData(utils.sessions.get.queryKey({input: {sessionId}}))?.title,
    stop: (sessionId) => rpc.chat.stop({sessionId}),
    notices: useNotices(),
    reportFailure: useReportFailure(),
    attention: useAttention(),
  }
  createKeyed(useEngine().engine, () => {
    const acting = useQuery(() => ({
      ...utils.tabs.acting.liveOptions({input: {tabId: notice.tab}}),
      placeholderData: (): BrowserTabActing[] => [],
      refetchOnReconnect: 'always' as const,
    }))
    const listed = createMemo<readonly BrowserTabActing[]>((previous = []) => {
      const current = acting.isSuccess ? acting.data : undefined
      if (current === undefined) return previous
      return current.map(
        (entry) => previous.find((seen) => seen.sessionId === entry.sessionId && seen.client === entry.client) ?? entry,
      )
    })
    return createMemo(mapArray(listed, (entry) => showActing(notice, entry)))
  })
}
