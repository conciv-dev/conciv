import {Effect} from 'effect'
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

export type HistoryAdapter = {
  readonly read: () => Effect.Effect<readonly HistoryCommand[], EvlogError>
  readonly append: (batch: WidgetHistoryBatch) => Effect.Effect<WidgetHistoryAppendOutcome, EvlogError>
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
    read: () =>
      Effect.tryPromise({
        try: (signal) => rpc.read({...key, writer}, {signal}),
        catch: (cause) => persistenceErrors.HISTORY_NOT_READ({widget: key.widget, ...causeFrom(cause)}),
      }).pipe(Effect.map(({commands}) => commands)),
    append: (batch) =>
      Effect.tryPromise({
        try: () => rpc.append({...key, writer, ...batch}),
        catch: (cause) => persistenceErrors.HISTORY_NOT_STORED({widget: key.widget, ...causeFrom(cause)}),
      }),
  }
}

export function memoryHistoryAdapter(): HistoryAdapter {
  const saved: {commands: readonly HistoryCommand[]} = {commands: []}
  return {
    read: () => Effect.sync(() => saved.commands),
    append: ({commands, truncate}) =>
      Effect.sync(() => {
        saved.commands = truncate ? commands : [...saved.commands, ...commands]
        return 'written'
      }),
  }
}
