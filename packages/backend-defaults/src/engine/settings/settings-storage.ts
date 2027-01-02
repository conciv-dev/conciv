import {join} from 'node:path'
import {EvlogError} from 'evlog'
import type {Storage} from 'unstorage'
import {isDeepStrictEqual} from 'node:util'
import {savePrivateFile} from '@conciv/home/state-dir'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'

import {z} from 'zod'
import {latest} from '@conciv/client'
import {Log} from '@internal/log/effect'
import {statics} from '@conciv/protocol/schema'
import type {LogSources} from '@conciv/home/log-settings'
import type {Maker} from '@conciv/protocol/schema/identifier'
import {eachInUnit, type LogSettings} from '@internal/log/server'
import * as Watcher from '@conciv/backend-app-api/core/filesystem/watcher'
import {causeFrom, engineErrors, engineRuntimeErrors} from '@conciv/errors'
import {effectiveLogs, type EffectiveLogs} from '@conciv/types/config-types'
import {decodePreferences, type Preferences} from '@conciv/types/preferences'
import {SettingsNamespaceSchema, type SettingsScope, type SettingsSnapshot} from '@conciv/protocol'
import {Context, Effect, FileSystem, Layer, PubSub, Schedule, Schema, Scope, Semaphore, Stream} from 'effect'

const WRITE_DEBOUNCE = '100 millis'

const RELOAD_DEBOUNCE = '100 millis'

const WRITE_RETRY_DELAY = '200 millis'

const WRITE_RETRIES = 3

const SavedSettingsSchema = z.record(z.string(), z.unknown())

const CONCIV_KEY = 'conciv.json'

export type SettingsLocation = {readonly storage?: Storage; readonly directory: string}

export type SettingsLocations = Record<SettingsScope, SettingsLocation>

export type SettingsFailure =
  | ReturnType<typeof engineRuntimeErrors.SETTINGS_NAMESPACE_REFUSED>
  | ReturnType<typeof engineRuntimeErrors.SETTINGS_FILE_UNREADABLE>
  | ReturnType<typeof engineRuntimeErrors.ENGINE_STOPPED>

export type SettingsFile = {
  readonly read: Effect.Effect<SettingsSnapshot, SettingsFailure>
  readonly set: (key: string, value: unknown) => Effect.Effect<SettingsSnapshot, SettingsFailure>
  readonly delete: (key: string) => Effect.Effect<SettingsSnapshot, SettingsFailure>
  readonly changes: Stream.Stream<SettingsSnapshot>
  readonly current: () => SettingsSnapshot
  readonly preferences: () => Preferences
}

export type Interface = {
  readonly file: (scope: SettingsScope, namespace: string) => Effect.Effect<SettingsFile, SettingsFailure>
  readonly inspectable: Effect.Effect<() => boolean>
  readonly effectiveLogs: (sources: LogSources) => Effect.Effect<EffectiveLogs>
  readonly logs: (sources: LogSources) => Stream.Stream<EffectiveLogs>
}

export const Service = Context.Service<Interface>('@conciv/Settings')

export function settingsOnDisk(folders: Record<SettingsScope, string>): SettingsLocations {
  return {
    global: locationAt(join(folders.global, 'settings')),
    project: locationAt(join(folders.project, 'settings')),
  }
}

function locationAt(directory: string): SettingsLocation {
  return {directory}
}

const writeSettings = (location: SettingsLocation, key: string, value: string) => {
  const storage = location.storage
  if (!storage)
    return savePrivateFile(join(location.directory, key), value).pipe(
      Effect.provide(NodeFileSystem.layer),
      Effect.mapError((cause) => engineErrors.SETTINGS_WRITE_FAILED(causeFrom(cause))),
    )
  return Effect.tryPromise({
    try: () => storage.setItem(key, value),
    catch: (cause) =>
      EvlogError.isEvlogError(cause) && cause.code ? cause : engineErrors.SETTINGS_WRITE_FAILED(causeFrom(cause)),
  })
}

const SettingsGeneration = Schema.String.check(Schema.isStartingWith('gen_')).pipe(
  Schema.brand('Settings.Generation'),
  Schema.annotate({identifier: 'Settings.Generation'}),
  statics((schema) => ({create: (ids: Maker) => schema.make('gen_' + ids.ascending())})),
)

export const layer = (
  locations: SettingsLocations,
  ids: Maker,
): Layer.Layer<Interface, SettingsFailure, Watcher.Interface | LogSettings.Interface> =>
  Layer.effect(Service, make(locations, ids))

const make = Effect.fn('settings.open')(function* (locations: SettingsLocations, ids: Maker) {
  const watcher = yield* Watcher.Service
  const lifetime = yield* Effect.scope
  const logging = yield* Effect.context<LogSettings.Interface>()
  const opened = new Map<string, SettingsFile>()
  const openLock = Semaphore.makeUnsafe(1)
  const admission = {closed: false}
  const open = (scope: SettingsScope, key: string): Effect.Effect<SettingsFile, SettingsFailure> =>
    openLock.withPermit(
      Effect.suspend(() => {
        const already = opened.get(`${scope}:${key}`)
        if (already) return Effect.succeed(already)
        if (admission.closed) return Effect.fail(engineRuntimeErrors.ENGINE_STOPPED())
        return openSettingsFile(locations[scope], {key, ids, watcher}).pipe(
          Effect.provide(logging),
          Scope.provide(lifetime),
          Effect.tap((made) => Effect.sync(() => opened.set(`${scope}:${key}`, made))),
        )
      }),
    )
  const file = Effect.fn('settings.file')(function* (scope: SettingsScope, namespace: string) {
    return yield* open(scope, yield* settingsKey(namespace))
  })
  const conciv = {project: yield* open('project', CONCIV_KEY), global: yield* open('global', CONCIV_KEY)}
  const effective = (sources: LogSources): Effect.Effect<EffectiveLogs> =>
    Effect.sync(() =>
      effectiveLogs({...sources, project: conciv.project.current().value, global: conciv.global.current().value}),
    ).pipe(Effect.withSpan('settings.effectiveLogs'))
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => {
      admission.closed = true
    }),
  )
  return Service.of({
    file,
    inspectable: Effect.sync(
      () => () => latest([conciv.global.preferences(), conciv.project.preferences()], 'inspectable'),
    ).pipe(Effect.withSpan('settings.inspectable')),
    effectiveLogs: effective,
    logs: (sources) =>
      Stream.merge(conciv.project.changes, conciv.global.changes).pipe(Stream.mapEffect(() => effective(sources))),
  })
})

function settingsKey(namespace: string): Effect.Effect<string, SettingsFailure> {
  const parsed = SettingsNamespaceSchema.safeParse(namespace)
  if (!parsed.success)
    return Effect.fail(
      engineRuntimeErrors.SETTINGS_NAMESPACE_REFUSED({namespace, reason: z.prettifyError(parsed.error)}),
    )
  return Effect.succeed(`${parsed.data}.json`)
}

type FileTarget = {readonly key: string; readonly ids: Maker; readonly watcher: Watcher.Interface}

const openSettingsFile = Effect.fn('settings.file.open')(function* (location: SettingsLocation, target: FileTarget) {
  yield* FileSystem.FileSystem.use((fs) => fs.makeDirectory(location.directory, {recursive: true})).pipe(
    Effect.provide(NodeFileSystem.layer),
    Effect.mapError((error) => engineErrors.SETTINGS_DIRECTORY_FAILED(causeFrom(error.reason.cause ?? error))),
    Effect.catch((error) =>
      Log.error('[core] the settings folder could not be made, changes made outside conciv are not followed', {
        directory: location.directory,
        cause: error,
      }),
    ),
  )
  const generation = SettingsGeneration.create(target.ids)
  const started = yield* readSaved(location, target.key).pipe(
    Effect.map((value): {value: Record<string, unknown>; failure: SettingsFailure | undefined} => ({
      value,
      failure: undefined,
    })),
    Effect.catch((failure) =>
      Log.error('[core] a settings file is unreadable, reading it as empty until it changes', {
        key: target.key,
        cause: failure,
      }).pipe(Effect.as({value: {}, failure})),
    ),
  )
  const held: {
    snapshot: SettingsSnapshot
    preferences: Preferences
    pending: boolean
    failure: SettingsFailure | undefined
    closed: boolean
  } = {
    snapshot: {generation, version: 0, value: started.value},
    preferences: decodePreferences(started.value),
    pending: false,
    failure: started.failure,
    closed: false,
  }
  const updates = yield* Effect.acquireRelease(PubSub.unbounded<SettingsSnapshot>(), (feed) => PubSub.shutdown(feed))
  const writes = yield* Effect.acquireRelease(PubSub.sliding<void>(1), (feed) => PubSub.shutdown(feed))
  const reloads = yield* Effect.acquireRelease(PubSub.sliding<void>(1), (feed) => PubSub.shutdown(feed))
  const lock = Semaphore.makeUnsafe(1)
  const applyLocal = (value: Record<string, unknown>): Effect.Effect<SettingsSnapshot> =>
    Effect.gen(function* () {
      held.snapshot = {generation, version: held.snapshot.version + 1, value}
      held.preferences = decodePreferences(value)
      held.pending = true
      yield* PubSub.publish(updates, held.snapshot)
      yield* PubSub.publish(writes, undefined)
      return held.snapshot
    })
  const mutate = (
    change: (value: Record<string, unknown>) => Record<string, unknown> | undefined,
  ): Effect.Effect<SettingsSnapshot, SettingsFailure> =>
    lock.withPermit(
      Effect.suspend(() => {
        if (held.closed) return Effect.fail(engineRuntimeErrors.ENGINE_STOPPED())
        if (held.failure) return Effect.fail(held.failure)
        const next = change(held.snapshot.value)
        return next === undefined ? Effect.succeed(held.snapshot) : applyLocal(next)
      }),
    )
  const writeNow = Effect.suspend(() => {
    if (!held.pending) return Effect.void
    const value = held.snapshot.value
    return writeSettings(location, target.key, `${JSON.stringify(value, null, 2)}\n`).pipe(
      Effect.retry({times: WRITE_RETRIES, schedule: Schedule.spaced(WRITE_RETRY_DELAY)}),
      Effect.andThen(
        Effect.sync(() => {
          held.pending = held.snapshot.value !== value
        }),
      ),
      Effect.catch((error) =>
        Log.error('[core] writing a settings file failed, keeping the change to write again', {
          key: target.key,
          cause: error,
        }),
      ),
    )
  }).pipe(Effect.withSpan('settings.write'))
  const reload = Effect.suspend(() => {
    if (held.pending) return Effect.void
    return readSaved(location, target.key).pipe(
      Effect.flatMap((next) => {
        held.failure = undefined
        if (isDeepStrictEqual(next, held.snapshot.value)) return Effect.void
        held.snapshot = {generation, version: held.snapshot.version + 1, value: next}
        held.preferences = decodePreferences(next)
        return PubSub.publish(updates, held.snapshot).pipe(Effect.asVoid)
      }),
      Effect.catch((failure) => {
        held.failure = failure
        return Log.error('[core] re-reading a changed settings file failed, keeping the last one', {
          key: target.key,
          cause: failure,
        })
      }),
    )
  }).pipe(Effect.withSpan('settings.reload'))
  yield* eachInUnit(
    () => 'settings.write',
    Stream.fromSubscription(yield* PubSub.subscribe(writes)).pipe(Stream.debounce(WRITE_DEBOUNCE)),
    () => lock.withPermit(writeNow),
  ).pipe(Effect.forkScoped({startImmediately: true}))
  yield* eachInUnit(
    () => 'settings.reload',
    Stream.fromSubscription(yield* PubSub.subscribe(reloads)).pipe(Stream.debounce(RELOAD_DEBOUNCE)),
    () => lock.withPermit(reload),
  ).pipe(Effect.forkScoped({startImmediately: true}))
  const watched = yield* target.watcher.subscribe(
    {path: location.directory, type: 'entries', names: [target.key]},
    PubSub.publish(reloads, undefined).pipe(Effect.asVoid),
  )
  yield* watched.pipe(
    Stream.runForEach(() => PubSub.publish(reloads, undefined)),
    Effect.forkScoped({startImmediately: true}),
  )
  yield* Effect.addFinalizer(() => lock.withPermit(writeNow))
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => {
      held.closed = true
    }),
  )
  return {
    read: Effect.suspend(() => (held.failure ? Effect.fail(held.failure) : Effect.succeed(held.snapshot))),
    set: Effect.fn('settings.set')(function* (key: string, next: unknown) {
      return yield* mutate((value) =>
        Object.hasOwn(value, key) && Object.is(value[key], next) ? undefined : {...value, [key]: next},
      )
    }),
    delete: Effect.fn('settings.delete')(function* (key: string) {
      return yield* mutate((value) =>
        Object.hasOwn(value, key)
          ? Object.fromEntries(Object.entries(value).filter(([name]) => name !== key))
          : undefined,
      )
    }),
    changes: Stream.unwrap(
      Effect.gen(function* () {
        const subscription = yield* PubSub.subscribe(updates)
        return Stream.concat(
          Stream.suspend(() => Stream.succeed(held.snapshot)),
          Stream.fromSubscription(subscription),
        )
      }),
    ),
    current: () => held.snapshot,
    preferences: () => held.preferences,
  }
})

const readSaved = Effect.fn('settings.readSaved')(function* (location: SettingsLocation, key: string) {
  const failed = (cause: unknown) => engineRuntimeErrors.SETTINGS_FILE_UNREADABLE({key, ...causeFrom(cause)})
  const storage = location.storage
  if (storage)
    return yield* Effect.tryPromise({
      try: async () => SavedSettingsSchema.parse((await storage.getItem(key)) ?? {}),
      catch: failed,
    })
  const fs = yield* FileSystem.FileSystem
  const text = yield* fs.readFileString(join(location.directory, key)).pipe(
    Effect.catchIf(
      (error) => error.reason._tag === 'NotFound',
      () => Effect.undefined,
    ),
    Effect.mapError(failed),
  )
  return yield* Effect.try({
    try: () => SavedSettingsSchema.parse(text === undefined ? {} : JSON.parse(text)),
    catch: failed,
  })
}, Effect.provide(NodeFileSystem.layer))
