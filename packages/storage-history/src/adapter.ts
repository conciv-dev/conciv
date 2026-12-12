import type {EvlogError} from 'evlog'
import {causeFrom, persistenceErrors} from '@conciv/errors'
import type {
  BrowserTabId,
  HistoryCommand,
  WidgetHistoryAppend,
  WidgetHistoryAppendOutcome,
  WidgetHistoryBatch,
  WidgetHistoryLog,
  WidgetHistoryRead,
  WidgetId,
} from '@conciv/protocol/schema/browser-tab'

export type HistoryTrust = 'trusted' | 'checking' | 'untrusted'

export type HistoryAdapter = {
  readonly read: (signal: AbortSignal) => Promise<readonly HistoryCommand[] | EvlogError>
  readonly append: (batch: WidgetHistoryBatch) => Promise<WidgetHistoryAppendOutcome | EvlogError>
  readonly trust: (listener: (trust: HistoryTrust) => void) => () => void
}

type HistoryRpc = {
  readonly read: (input: WidgetHistoryRead, options?: {readonly signal?: AbortSignal}) => Promise<WidgetHistoryLog>
  readonly append: (input: WidgetHistoryAppend) => Promise<WidgetHistoryAppendOutcome>
}

type EngineTrust = {
  readonly status: () => string
  readonly subscribe: (listener: (status: string) => void) => () => void
}

function historyTrust(status: string): HistoryTrust {
  if (status === 'trusted' || status === 'checking') return status
  return 'untrusted'
}

export function engineHistoryAdapter(options: {
  readonly rpc: HistoryRpc
  readonly key: {readonly widget: WidgetId; readonly tab: BrowserTabId}
  readonly trust: EngineTrust
}): HistoryAdapter {
  const {rpc, key, trust} = options
  const writer = crypto.randomUUID()
  return {
    read: async (signal) => {
      try {
        return (await rpc.read({...key, writer}, {signal})).commands
      } catch (cause) {
        return persistenceErrors.HISTORY_NOT_READ({widget: key.widget, ...causeFrom(cause)})
      }
    },
    append: async (batch) => {
      try {
        return await rpc.append({...key, writer, ...batch})
      } catch (cause) {
        return persistenceErrors.HISTORY_NOT_STORED({widget: key.widget, ...causeFrom(cause)})
      }
    },
    trust: (listener) => {
      listener(historyTrust(trust.status()))
      return trust.subscribe((status) => listener(historyTrust(status)))
    },
  }
}

export function memoryHistoryAdapter(): HistoryAdapter {
  const saved: {commands: readonly HistoryCommand[]} = {commands: []}
  return {
    read: async () => saved.commands,
    append: async ({commands, truncate}) => {
      saved.commands = truncate ? commands : [...saved.commands, ...commands]
      return 'written'
    },
    trust: (listener) => {
      listener('trusted')
      return () => {}
    },
  }
}
