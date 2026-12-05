import {Effect, Exit, Scope} from 'effect'
import {makeEngineRpcClient, type EngineConnection} from '@conciv/client'
import type {BrowserTabId, WidgetId} from '@conciv/protocol/schema/browser-tab'
import {engineHistoryAdapter, memoryHistoryAdapter, persistHistory, type StoredHistory} from '@internal/storage-history'

export type WidgetHistoryKey = {readonly widget: WidgetId; readonly tab: BrowserTabId}

function watchTrust(trust: EngineConnection['trust']) {
  return (listener: (trusted: boolean) => void): (() => void) => {
    listener(trust.status() === 'trusted')
    return trust.subscribe((status) => listener(status === 'trusted'))
  }
}

export function persistWidgetHistory(
  stored: StoredHistory,
  connection: EngineConnection,
  key: WidgetHistoryKey | undefined,
): () => void {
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
    }).pipe(Scope.provide(scope)),
  )
  return () => Effect.runSync(Scope.close(scope, Exit.void))
}
