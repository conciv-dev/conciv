import {Effect, Exit, Scope} from 'effect'
import type {PlainLog} from '@internal/log'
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

export function persistWidgetHistory({
  stored,
  connection,
  key,
  log,
}: {
  readonly stored: StoredHistory
  readonly connection: EngineConnection
  readonly key: WidgetHistoryKey | undefined
  readonly log: PlainLog
}): () => void {
  if (key === undefined) stored.settle()
  const adapter =
    key === undefined
      ? memoryHistoryAdapter()
      : engineHistoryAdapter(makeEngineRpcClient(() => connection).history, key)
  const scope = Effect.runSync(Scope.make())
  Effect.runSync(
    persistHistory({
      log,
      adapter,
      changes: stored.changes,
      restore: stored.restore,
      settled: stored.settle,
      trust: watchTrust(connection.trust),
    }).pipe(Scope.provide(scope)),
  )
  return () => Effect.runSync(Scope.close(scope, Exit.void))
}
