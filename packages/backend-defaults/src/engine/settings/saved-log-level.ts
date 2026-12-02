import {Effect, Stream} from 'effect'
import {z} from 'zod'
import {LogLevelSchema, type LogLevel} from '@conciv/types/config-types'
import type {SettingsScope} from '@conciv/protocol'
import type {createSettingsStorage} from './settings-storage.js'

type SettingsStorage = ReturnType<typeof createSettingsStorage>

export function savedLogLevel(
  settings: SettingsStorage,
  configured: LogLevel,
  signal: AbortSignal,
): Stream.Stream<LogLevel, unknown> {
  return savedSetting(settings, 'logLevel', LogLevelSchema, configured, signal)
}

export function savedLogRedact(
  settings: SettingsStorage,
  configured: boolean,
  signal: AbortSignal,
): Stream.Stream<boolean, unknown> {
  return savedSetting(settings, 'logRedact', z.boolean(), configured, signal)
}

function savedSetting<Value>(
  settings: SettingsStorage,
  key: string,
  schema: z.ZodType<Value>,
  configured: Value,
  signal: AbortSignal,
): Stream.Stream<Value, unknown> {
  return Stream.zipLatest(
    scopeSetting(settings, 'project', key, schema, signal),
    scopeSetting(settings, 'global', key, schema, signal),
  ).pipe(Stream.map(([project, global]) => project ?? global ?? configured))
}

function scopeSetting<Value>(
  settings: SettingsStorage,
  scope: SettingsScope,
  key: string,
  schema: z.ZodType<Value>,
  signal: AbortSignal,
): Stream.Stream<Value | undefined, unknown> {
  return Stream.unwrap(
    Effect.tryPromise({try: () => settings.file(scope, 'conciv'), catch: (error) => error}).pipe(
      Effect.map((file) => Stream.fromAsyncIterable(file.changes(signal), (error) => error)),
    ),
  ).pipe(Stream.map((snapshot) => schema.safeParse(snapshot.value[key]).data))
}
