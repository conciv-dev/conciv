import {Effect, Layer, ManagedRuntime, Stream} from 'effect'
import {effectiveLogs, type EffectiveLogs} from '@conciv/types/config-types'
import {
  EventLevel,
  type LogEvent,
  type LogLevels,
  type LogsAttributes,
  type LogsQuery,
  type LogsTailInput,
  type LogsWriteInput,
  type SettingsSnapshot,
} from '@conciv/protocol'
import {LogSettings} from '@internal/log'
import {clientEventRow, keptAtLevel} from '@internal/logs-query/client-event'
import {toLogEvent, type StoredLogEvent} from '@internal/logs-query/rows'
import * as LogRows from '@internal/logs-query/log-rows'
import * as Logs from '@internal/logs-query/logs'
import {memoryLayer} from '@internal/logs-query/memory-rows'
import {channel} from './fake-channel.js'
import type {Call} from './fake-types.js'

type ConcivSettings = {readonly project: SettingsSnapshot; readonly global: SettingsSnapshot}

export function createLogs(settings: () => ConcivSettings) {
  const current = (): EffectiveLogs =>
    effectiveLogs({env: {}, config: {}, project: settings().project.value, global: settings().global.value})
  const shown: {levels: LogLevels} = {levels: {...current(), dropped: 0}}
  const changes = channel<LogLevels>()
  const followed = channel<EffectiveLogs>()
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
  const run = <A, E>(flow: Effect.Effect<A, E, LogRows.Interface>) => runtime.runPromise(flow)
  const follow = (): void => {
    const next = {...current(), dropped: 0}
    if (JSON.stringify(next) === JSON.stringify(shown.levels)) return
    shown.levels = next
    changes.push(next)
    followed.push(current())
  }
  const store = (event: Readonly<Record<string, unknown>>): void => {
    if (!LogSettings.kept(current(), EventLevel.catch('info').parse(event['level']))) return
    void run(LogRows.Service.use((logRows) => logRows.insert([engineRow(event, Date.now())])))
  }
  const logSettings = LogSettings.Service.of({
    read: current,
    changes: Stream.suspend(() =>
      Stream.concat(
        Stream.make(current()),
        Stream.fromAsyncIterable(followed.read(undefined), (error) => error).pipe(Stream.orDie),
      ),
    ),
    follow: () => Effect.void,
    log: (level, fields) => store({level, timestamp: new Date().toISOString(), service: 'conciv', ...fields}),
    drain: (context) => store(context.event),
    rpc: {drain: (context) => store(context.event)},
    openUnits: new WeakSet(),
  })
  const handlers = {
    level: async function* (_input: unknown, call: Call) {
      const later = changes.read(call.signal)
      yield shown.levels
      yield* later
    },
    write: async (input: LogsWriteInput) => {
      await run(
        Logs.write(
          input.events.filter((event) => keptAtLevel(shown.levels.level, event)),
          Date.now(),
          'local',
        ),
      )
      return {ok: true as const}
    },
    query: async (input: LogsQuery) => ({level: shown.levels.level, ...(await run(Logs.query(input)))}),
    attributes: (input: LogsAttributes) => run(Logs.attributes(input)),
    tail: async (input: LogsTailInput, call: Call) => {
      const matches = await run(Logs.tail(input))
      return tailed(inserted.read(call.signal), matches)
    },
    cleanup: () => ({result: 'success' as const, deleted: 0}),
  }
  return {follow, handlers, logSettings}
}

function engineRow(event: Readonly<Record<string, unknown>>, now: number): StoredLogEvent {
  const text = (key: string, otherwise: string): string => {
    const value = event[key]
    return typeof value === 'string' ? value : otherwise
  }
  const level = EventLevel.catch('info').parse(event['level'])
  const timestamp = text('timestamp', new Date(now).toISOString())
  const row = clientEventRow({level, timestamp, service: text('service', 'conciv'), fields: {...event}}, now, 'fake')
  return {...row, environment: text('environment', 'fake'), source: 'engine'}
}

async function* tailed(rows: AsyncIterable<StoredLogEvent>, matches: (row: LogEvent) => boolean) {
  for await (const row of rows) {
    const event = toLogEvent(row)
    if (matches(event)) yield event
  }
}
