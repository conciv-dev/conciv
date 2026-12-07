import {Effect, Layer, ManagedRuntime} from 'effect'
import {
  contractError,
  engineContractErrors,
  type LogEvent,
  type LogLevels,
  type LogsAttributes,
  type LogsQuery,
  type LogsTailInput,
  type LogsWriteInput,
  type SetLogLevelInput,
  type SetLogRedactInput,
} from '@conciv/protocol'
import {keptAtLevel} from '@internal/logs-query/client-event'
import {toLogEvent, type StoredLogEvent} from '@internal/logs-query/rows'
import * as LogRows from '@internal/logs-query/log-rows'
import * as Logs from '@internal/logs-query/logs'
import {memoryLayer} from '@internal/logs-query/memory-rows'
import {channel} from './fake-channel.js'
import type {Call} from './fake-types.js'

const LOGS_ERRORS = engineContractErrors('BAD_REQUEST', 'LOGS_WHERE', 'LOGS_TOO_BROAD')

export function createLogs() {
  const levels: LogLevels = {engine: 'error', widget: 'error', redact: false, dropped: 0}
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
    setRedact: (input: SetLogRedactInput) => {
      levels.redact = input.redact
      changes.push({...levels})
      return {...levels}
    },
    write: async (input: LogsWriteInput) => {
      await run(
        Logs.write(
          input.events.filter((event) => keptAtLevel(levels.widget, event)),
          Date.now(),
          'local',
        ),
      )
      return {ok: true as const}
    },
    query: async (input: LogsQuery) => ({level: levels.engine, ...(await run(Logs.query(input)))}),
    attributes: (input: LogsAttributes) => run(Logs.attributes(input)),
    tail: async (input: LogsTailInput, call: Call) => {
      const matches = await run(Logs.tail(input))
      return tailed(inserted.read(call.signal), matches)
    },
    cleanup: () => ({result: 'success' as const, deleted: 0}),
  }
}

async function* tailed(rows: AsyncIterable<StoredLogEvent>, matches: (row: LogEvent) => boolean) {
  for await (const row of rows) {
    const event = toLogEvent(row)
    if (matches(event)) yield event
  }
}
