import {Duration, Effect} from 'effect'
import type {EvlogError} from 'evlog'
import {causeFrom, persistenceErrors} from '@conciv/errors'
import type {BrowserTabId, WidgetHistoryRead, WidgetHistoryWrite, WidgetId} from '@conciv/protocol/schema/browser-tab'
import {encodeStack} from './codec.js'
import {emptyStack} from './stack.js'

type HistoryRead = {readonly value: string; readonly created: boolean}

export type HistoryAdapter = {
  readonly read: () => Effect.Effect<HistoryRead, EvlogError>
  readonly write: (value: string) => Effect.Effect<{readonly applied: boolean}, EvlogError>
}

type HistoryRpc = {
  readonly read: (input: WidgetHistoryRead, options?: {readonly signal?: AbortSignal}) => Promise<HistoryRead>
  readonly write: (input: WidgetHistoryWrite) => Promise<{readonly applied: boolean}>
}

export function engineHistoryAdapter(
  rpc: HistoryRpc,
  key: {readonly widget: WidgetId; readonly tab: BrowserTabId},
  options: {readonly readTimeoutMs: number},
): HistoryAdapter {
  const writer = crypto.randomUUID()
  return {
    read: () =>
      Effect.tryPromise({
        try: (signal) => rpc.read({...key, writer}, {signal}),
        catch: (cause) => persistenceErrors.HISTORY_NOT_READ({widget: key.widget, ...causeFrom(cause)}),
      }).pipe(
        Effect.timeoutOrElse({
          duration: Duration.millis(options.readTimeoutMs),
          orElse: () =>
            Effect.fail(
              persistenceErrors.HISTORY_NOT_READ({
                widget: key.widget,
                internal: {readTimeoutMs: options.readTimeoutMs},
              }),
            ),
        }),
        Effect.map(({value, created}) => ({value, created})),
      ),
    write: (value) =>
      Effect.tryPromise({
        try: () => rpc.write({...key, writer, value}),
        catch: (cause) => persistenceErrors.HISTORY_NOT_STORED({widget: key.widget, ...causeFrom(cause)}),
      }).pipe(Effect.map(({applied}) => ({applied}))),
  }
}

export function memoryHistoryAdapter(): HistoryAdapter {
  const saved: {value: string | undefined} = {value: undefined}
  return {
    read: () =>
      Effect.sync(() => ({value: saved.value ?? encodeStack(emptyStack()), created: saved.value === undefined})),
    write: (value) =>
      Effect.sync(() => {
        saved.value = value
        return {applied: true}
      }),
  }
}
