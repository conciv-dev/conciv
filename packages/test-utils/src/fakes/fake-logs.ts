import {Effect, Layer, ManagedRuntime} from 'effect'
import type {LogLevel} from '@conciv/types/config-types'
import {
  contractError,
  engineContractErrors,
  EventLevel,
  type ClientLogEvent,
  type LogLevels,
  type LogsAttributes,
  type LogsQuery,
  type LogsTailInput,
  type LogsWriteInput,
  type SetLogLevelInput,
} from '@conciv/protocol'
import {toLogEvent, type StoredLogEvent} from '@internal/logs-query/rows'
import * as LogRows from '@internal/logs-query/log-rows'
import * as Logs from '@internal/logs-query/logs'
import {memoryLayer} from '@internal/logs-query/memory-rows'
import {channel} from './fake-channel.js'
import type {Call} from './fake-types.js'

const LOGS_ERRORS = engineContractErrors('BAD_REQUEST', 'LOGS_WHERE', 'LOGS_TOO_BROAD')

function kept(level: LogLevel, event: ClientLogEvent): boolean {
  return level !== 'off' && EventLevel.options.indexOf(event.level) >= EventLevel.options.indexOf(level)
}

export function createLogs() {
  const levels: LogLevels = {engine: 'error', widget: 'error', dropped: 0}
  const changes = channel<LogLevels>()
  const inserted = channel<StoredLogEvent>()
  const rows = Layer.effect(
    LogRows.Service,
    LogRows.Service.useSync((memory) =>
      LogRows.Service.of({
        ...memory,
        insert: (stored) =>
          memory.insert(stored).pipe(Effect.andThen(Effect.sync(() => stored.forEach((row) => inserted.push(row))))),
      }),
    ),
  ).pipe(Layer.provide(memoryLayer))
  const runtime = ManagedRuntime.make(rows)
  const run = <A>(flow: Effect.Effect<A, Parameters<typeof contractError>[0], LogRows.Interface>) =>
    runtime.runPromise(flow.pipe(Effect.mapError((failure) => contractError(failure, LOGS_ERRORS))))
  return {
    level: async function* (_input: unknown, call: Call) {
      const later = changes.read(call.signal)
      yield {...levels}
      yield* later
    },
    setLevel: (input: SetLogLevelInput) => {
      if (input.scope !== 'widget') levels.engine = input.level
      if (input.scope !== 'engine') levels.widget = input.level
      changes.push({...levels})
      return {...levels}
    },
    write: async (input: LogsWriteInput) => {
      await run(
        Logs.write(
          input.events.filter((event) => kept(levels.widget, event)),
          Date.now(),
          'local',
        ),
      )
      return {ok: true as const}
    },
    query: async (input: LogsQuery) => ({level: levels.engine, ...(await run(Logs.query(input)))}),
    attributes: (input: LogsAttributes) => run(Logs.attributes(input)),
    tail: async function* (input: LogsTailInput, call: Call) {
      for await (const row of inserted.read(call.signal)) if (Logs.tailMatches(row, input)) yield toLogEvent(row)
    },
    cleanup: () => ({result: 'success' as const, deleted: 0}),
  }
}
