import {usePlatform} from './platform.js'
import {onCleanup, untrack} from 'solid-js'
import {useEngine} from './engine-provider.js'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {createSimpleContext} from '@conciv/frontend-plugin-api'
import {useBrowserTab} from '../runtime/browser-tab/browser-tab-provider.js'
import {createBrowserHistory, type RouterHistory} from '@tanstack/solid-router'
import {type EngineConnection, makeEngineRpcClient, type TrustStatus} from '@conciv/client'
import {
  createStoredHistory,
  engineHistoryAdapter,
  type HistoryTrust,
  memoryHistoryAdapter,
} from '@internal/storage-history'

type Navigation = {
  readonly history: RouterHistory
  readonly settled: Promise<void>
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

function navigationHistory(): Navigation {
  const platform = usePlatform()
  const navigation = platform.navigation
  if (navigation === 'browser') {
    const history = createBrowserHistory()
    onCleanup(() => history.destroy())
    return {history, settled: Promise.resolve()}
  }
  if (typeof navigation === 'object') return {history: navigation.history, settled: Promise.resolve()}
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
  return {history: stored.history, settled: connection === undefined ? Promise.resolve() : stored.ready}
}

export const {use: useHistory, provider: HistoryProvider} = createSimpleContext({
  name: 'History',
  gate: false,
  init: navigationHistory,
})
