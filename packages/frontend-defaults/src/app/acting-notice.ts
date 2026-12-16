import {onCleanup, untrack, type Accessor} from 'solid-js'
import {createKeyed} from '@conciv/frontend-plugin-api'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {useQueryClient, type ConcivClient} from '@conciv/client'
import type {BrowserTabId} from '@conciv/types/chat-types'
import type {Log} from 'evlog'
import {useBrowserTab} from '../runtime/browser-tab/browser-tab-provider.js'
import {useAttention, useNotices} from '../shell/notice-context.js'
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
  readonly stop: (sessionId: string) => Promise<unknown>
  readonly notices: NoticeStore
  readonly attention: Attention
  readonly log: Log
}

type ActingCall = {
  readonly sessionID: string
  readonly client: string | null
  readonly phase: 'started' | 'ended'
}

const UNNAMED_AGENT = 'An agent'

function actingKey(sessionId: string): string {
  return `acting:${sessionId}`
}

function stillActing(running: Map<string, number>, call: ActingCall): boolean {
  const count = (running.get(call.sessionID) ?? 0) + (call.phase === 'started' ? 1 : -1)
  if (count > 0) running.set(call.sessionID, count)
  else running.delete(call.sessionID)
  return count > 0
}

function raiseNotice(input: ActingNotice, call: ActingCall): void {
  const {sessionID} = call
  const panelOpen = untrack(input.panelOpen)
  if (panelOpen && sessionID === untrack(input.active)) return
  const key = actingKey(sessionID)
  const title = `${call.client ?? input.title(sessionID) ?? UNNAMED_AGENT} is acting on this page`
  input.notices.notify(title, {
    key,
    persist: true,
    actions: [
      {label: 'Open', run: () => void input.open(sessionID)},
      {label: 'Stop', run: () => void input.stop(sessionID)},
    ],
  })
  if (!panelOpen) input.attention.notify({id: key, title, sessionId: sessionID, until: 'settled'})
}

function endNotice(input: ActingNotice, sessionId: string): void {
  input.notices.remove(actingKey(sessionId))
  input.attention.clear(actingKey(sessionId))
}

async function noticeActing(input: ActingNotice, signal: AbortSignal): Promise<void> {
  const running = new Map<string, number>()
  try {
    for await (const event of input.client.event.subscribe({types: ['tab.acting'], signal})) {
      if (signal.aborted) return
      if (event.type !== 'tab.acting' || event.data.tabId !== input.tab) continue
      if (!stillActing(running, event.data)) endNotice(input, event.data.sessionID)
      else if (event.data.phase === 'started') raiseNotice(input, event.data)
    }
  } catch (error) {
    if (!signal.aborted)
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
    title: (sessionId) => queryClient.getQueryData(utils.sessions.get.queryKey({input: {sessionId}}))?.title,
    stop: (sessionId) => rpc.chat.stop({sessionId}),
    notices: useNotices(),
    attention: useAttention(),
    log: useLog(),
  }
  createKeyed(useEngine().engine, () => {
    const subscription = new AbortController()
    onCleanup(() => subscription.abort())
    void noticeActing(notice, subscription.signal)
  })
}
