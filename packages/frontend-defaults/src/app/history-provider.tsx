import {createResource, onCleanup, untrack, type Accessor} from 'solid-js'
import {createBrowserHistory, type RouterHistory} from '@tanstack/solid-router'
import {
  createStoredHistory,
  engineHistoryAdapter,
  memoryHistoryAdapter,
  type HistoryTrust,
} from '@internal/storage-history'
import {makeEngineRpcClient, type EngineConnection, type TrustStatus} from '@conciv/client'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {useBrowserTab} from '../runtime/browser-tab/browser-tab-provider.js'
import {useEngine} from './engine-provider.js'
import {usePlatform} from './platform.js'
import {createSimpleContext} from './simple-context.js'

type Navigation = {
  readonly history: RouterHistory
  readonly settled: Promise<void>
  readonly ready: Accessor<boolean>
}

const HISTORY_WRITE_DEADLINE_MS = 3000

function historyTrust(status: TrustStatus): HistoryTrust {
  return status === 'trusted' || status === 'checking' ? status : 'untrusted'
}

function watchHistoryTrust(trust: EngineConnection['trust']) {
  return (listener: (trust: HistoryTrust) => void): (() => void) => {
    listener(historyTrust(trust.status()))
    return trust.subscribe((status) => listener(historyTrust(status)))
  }
}

function restored(settled: Promise<void>): Navigation['ready'] {
  const [landed] = createResource(() => settled.then(() => true))
  return () => landed() === true
}

function settledNavigation(history: RouterHistory, settled: Promise<void>): Navigation {
  return {history, settled, ready: restored(settled)}
}

function navigationHistory(): Navigation {
  const platform = usePlatform()
  const navigation = platform.navigation
  if (navigation === 'browser') {
    const history = createBrowserHistory()
    onCleanup(() => history.destroy())
    return settledNavigation(history, Promise.resolve())
  }
  if (typeof navigation === 'object') return settledNavigation(navigation.history, Promise.resolve())
  const {tab, persist} = useBrowserTab()
  const connection = untrack(useEngine().engine)?.connection
  const adapter =
    persist && connection !== undefined
      ? engineHistoryAdapter({
          rpc: makeEngineRpcClient(() => connection).history,
          key: {widget: platform.id, tab},
          trust: watchHistoryTrust(connection.trust),
        })
      : memoryHistoryAdapter()
  const stored = createStoredHistory({adapter, log: useLog(), writeDeadlineMs: HISTORY_WRITE_DEADLINE_MS})
  onCleanup(() => stored.history.destroy())
  return settledNavigation(stored.history, connection === undefined ? Promise.resolve() : stored.ready)
}

export const {use: useHistory, provider: HistoryProvider} = createSimpleContext({
  name: 'History',
  gate: true,
  init: navigationHistory,
})
