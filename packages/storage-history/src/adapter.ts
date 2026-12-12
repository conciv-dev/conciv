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

export type HistoryAdapter = {
  readonly read: (signal: AbortSignal) => Promise<readonly HistoryCommand[]>
  readonly append: (batch: WidgetHistoryBatch) => Promise<WidgetHistoryAppendOutcome>
}

type HistoryRpc = {
  readonly read: (input: WidgetHistoryRead, options?: {readonly signal?: AbortSignal}) => Promise<WidgetHistoryLog>
  readonly append: (input: WidgetHistoryAppend) => Promise<WidgetHistoryAppendOutcome>
}

export function engineHistoryAdapter(
  rpc: HistoryRpc,
  key: {readonly widget: WidgetId; readonly tab: BrowserTabId},
): HistoryAdapter {
  const writer = crypto.randomUUID()
  return {
    read: (signal) =>
      rpc.read({...key, writer}, {signal}).then(
        ({commands}) => commands,
        (cause: unknown) => {
          throw persistenceErrors.HISTORY_NOT_READ({widget: key.widget, ...causeFrom(cause)})
        },
      ),
    append: (batch) =>
      rpc.append({...key, writer, ...batch}).catch((cause: unknown) => {
        throw persistenceErrors.HISTORY_NOT_STORED({widget: key.widget, ...causeFrom(cause)})
      }),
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
  }
}
