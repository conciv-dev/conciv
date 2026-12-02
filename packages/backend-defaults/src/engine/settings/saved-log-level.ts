import {Effect, Stream} from 'effect'
import {LogLevelSchema, type LogLevel} from '@conciv/types/config-types'
import type {SettingsScope} from '@conciv/protocol'
import type {createSettingsStorage} from './settings-storage.js'

type SettingsStorage = ReturnType<typeof createSettingsStorage>

export function savedLogLevel(
  settings: SettingsStorage,
  configured: LogLevel,
  signal: AbortSignal,
): Stream.Stream<LogLevel, unknown> {
  return Stream.zipLatest(scopeLogLevel(settings, 'project', signal), scopeLogLevel(settings, 'global', signal)).pipe(
    Stream.map(([project, global]) => project ?? global ?? configured),
  )
}

function scopeLogLevel(
  settings: SettingsStorage,
  scope: SettingsScope,
  signal: AbortSignal,
): Stream.Stream<LogLevel | undefined, unknown> {
  return Stream.unwrap(
    Effect.tryPromise({try: () => settings.file(scope, 'conciv'), catch: (error) => error}).pipe(
      Effect.map((file) => Stream.fromAsyncIterable(file.changes(signal), (error) => error)),
    ),
  ).pipe(Stream.map((snapshot) => parseLogLevel(snapshot.value['logLevel'])))
}

function parseLogLevel(value: unknown): LogLevel | undefined {
  const parsed = LogLevelSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}
