import {Effect} from 'effect'
import type {EvlogError} from 'evlog'
import {causeFrom, persistenceErrors} from '@conciv/errors'
import type {BrowserTabId, WidgetHistoryRead, WidgetHistoryWrite, WidgetId} from '@conciv/protocol/schema/browser-tab'
import {encodeStack} from './codec.js'
import {emptyStack} from './stack.js'

export type HistoryAdapter = {
  readonly read: () => Effect.Effect<string, EvlogError>
  readonly write: (value: string) => Effect.Effect<{readonly applied: boolean}, EvlogError>
}

type HistoryRpc = {
  readonly read: (input: WidgetHistoryRead) => Promise<{readonly value: string}>
  readonly write: (input: WidgetHistoryWrite) => Promise<{readonly applied: boolean}>
}

export function engineHistoryAdapter(
  rpc: HistoryRpc,
  key: {readonly widget: WidgetId; readonly tab: BrowserTabId},
): HistoryAdapter {
  const writer = crypto.randomUUID()
  return {
    read: () =>
      Effect.tryPromise({
        try: () => rpc.read({...key, writer}),
        catch: (cause) => persistenceErrors.HISTORY_NOT_READ({widget: key.widget, ...causeFrom(cause)}),
      }).pipe(Effect.map(({value}) => value)),
    write: (value) =>
      Effect.tryPromise({
        try: () => rpc.write({...key, writer, value}),
        catch: (cause) => persistenceErrors.HISTORY_NOT_STORED({widget: key.widget, ...causeFrom(cause)}),
      }).pipe(Effect.map(({applied}) => ({applied}))),
  }
}

export function memoryHistoryAdapter(): HistoryAdapter {
  const saved = {value: encodeStack(emptyStack())}
  return {
    read: () => Effect.sync(() => saved.value),
    write: (value) =>
      Effect.sync(() => {
        saved.value = value
        return {applied: true}
      }),
  }
}
