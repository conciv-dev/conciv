import {Effect, Exit, Scope} from 'effect'
import {useContext} from 'solid-js'
import {WidgetLogContext} from '@conciv/frontend-plugin-api/host'
import {makeEngineRpcClient, type EngineConnection, type TrustStatus} from '@conciv/client'
import type {BrowserTabId, WidgetId} from '@conciv/protocol/schema/browser-tab'
import {engineHistoryAdapter, memoryHistoryAdapter, persistHistory, type StoredHistory} from '@internal/storage-history'

export type WidgetHistoryKey = {readonly widget: WidgetId; readonly tab: BrowserTabId}

function historyTrust(status: TrustStatus): 'trusted' | 'checking' | 'untrusted' {
  if (status === 'trusted' || status === 'checking') return status
  return 'untrusted'
}

function watchTrust(trust: EngineConnection['trust']) {
  return (listener: (trust: 'trusted' | 'checking' | 'untrusted') => void): (() => void) => {
    listener(historyTrust(trust.status()))
    return trust.subscribe((status) => listener(historyTrust(status)))
  }
}

export function persistWidgetHistory(
  stored: StoredHistory,
  connection: EngineConnection,
  key: WidgetHistoryKey | undefined,
): () => void {
  if (key === undefined) stored.settle()
  const adapter =
    key === undefined
      ? memoryHistoryAdapter()
      : engineHistoryAdapter(makeEngineRpcClient(() => connection).history, key)
  const scope = Effect.runSync(Scope.make())
  Effect.runSync(
    persistHistory({
      adapter,
      changes: stored.changes,
      restore: stored.restore,
      settled: stored.settle,
      trust: watchTrust(connection.trust),
    }).pipe(Scope.provide(scope), Effect.provide(useContext(WidgetLogContext).layer)),
  )
  return () => Effect.runSync(Scope.close(scope, Exit.void))
}
