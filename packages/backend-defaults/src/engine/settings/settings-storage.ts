import {EventEmitter, on} from 'node:events'
import {mkdir, rename, rm, writeFile} from 'node:fs/promises'
import {dirname, join} from 'node:path'
import {createStorage, type Driver, type Storage} from 'unstorage'
import fsDriver from 'unstorage/drivers/fs'
import {debounce} from 'devframe/utils/debounce'
import {createSharedState} from 'devframe/utils/shared-state'
import {z} from 'zod'
import {Effect, Queue, Schema, Stream} from 'effect'
import type {Maker} from '@conciv/protocol/schema/identifier'
import {statics} from '@conciv/protocol/schema/schema'
import {SettingsNamespaceSchema, type SettingsScope, type SettingsSnapshot} from '@conciv/protocol'
import {mergeSettings, type SettingsState} from '@conciv/client'
import {effectiveLogs, type EffectiveLogs, type SettingsDefaults} from '@conciv/types/config-types'
import type {LogSources} from '@conciv/home/log-settings'
import type {EngineRuntime} from '../lib/logging.js'
import {engineRuntimeErrors} from '@conciv/errors'
import {Log} from '@internal/log'
import {promiseInUnit} from '@internal/log/server'

const WRITE_DEBOUNCE_MS = 100

const SavedSettingsSchema = z.record(z.string(), z.unknown())

const InspectableSchema = z.boolean().catch(false)

export type SettingsStorages = Record<SettingsScope, Storage>

export function settingsOnDisk(folders: Record<SettingsScope, string>): SettingsStorages {
  return {
    global: createStorage({driver: atomicFsDriver(join(folders.global, 'settings'))}),
    project: createStorage({driver: atomicFsDriver(join(folders.project, 'settings'))}),
  }
}

function atomicFsDriver(base: string): Driver {
  const files = fsDriver({base})
  return {
    ...files,
    name: 'conciv-atomic-fs',
    async setItem(key, value) {
      const path = join(base, ...key.split(':'))
      const temporary = `${path}.${process.pid}.tmp`
      await mkdir(dirname(path), {recursive: true})
      try {
        await writeFile(temporary, value, 'utf8')
        await rename(temporary, path)
      } catch (error) {
        await rm(temporary, {force: true})
        throw error
      }
    },
  }
}

const SettingsGeneration = Schema.String.check(Schema.isStartingWith('gen_')).pipe(
  Schema.brand('Settings.Generation'),
  Schema.annotate({identifier: 'Settings.Generation'}),
  statics((schema) => ({create: (ids: Maker) => schema.make('gen_' + ids.ascending())})),
)

export function createSettingsStorage(storages: SettingsStorages, runtime: EngineRuntime, ids: Maker) {
  const generation = SettingsGeneration.create(ids)
  const files = new Map<string, Promise<SettingsFile>>()
  const file = (scope: SettingsScope, namespace: string): Promise<SettingsFile> => {
    const key = settingsKey(namespace)
    const opened = files.get(`${scope}:${key}`) ?? openSettingsFile(storages[scope], key, generation, runtime)
    files.set(`${scope}:${key}`, opened)
    return opened
  }
  const effective = async (sources: LogSources): Promise<EffectiveLogs> => {
    const [project, global] = await Promise.all([file('project', 'conciv'), file('global', 'conciv')])
    return effectiveLogs({...sources, project: project.current().value, global: global.current().value})
  }
  return {
    file,
    inspectable: async (defaults: SettingsDefaults): Promise<() => boolean> => {
      const [project, global] = await Promise.all([file('project', 'conciv'), file('global', 'conciv')])
      return () =>
        InspectableSchema.parse(
          mergeSettings(project.current().value, global.current().value).inspectable ?? defaults.inspectable,
        )
    },
    effectiveLogs: effective,
    logs: (sources: LogSources): Stream.Stream<EffectiveLogs> =>
      Stream.unwrap(
        Effect.promise(() => Promise.all([file('project', 'conciv'), file('global', 'conciv')])).pipe(
          Effect.map(([project, global]) =>
            Stream.concat(Stream.succeed(undefined), Stream.merge(fileChanges(project), fileChanges(global))).pipe(
              Stream.mapEffect(() => Effect.promise(() => effective(sources))),
            ),
          ),
        ),
      ),
    close: async (): Promise<void> => {
      await Promise.all([...files.values()].map(async (opened) => (await opened).flush()))
    },
  }
}

function fileChanges(file: SettingsFile): Stream.Stream<void> {
  return Stream.callback<void>((queue) =>
    Effect.acquireRelease(
      Effect.promise(() => file.subscribe(() => void Queue.offerUnsafe(queue, undefined))),
      (stop) => Effect.sync(stop),
    ),
  )
}

function settingsKey(namespace: string): string {
  const parsed = SettingsNamespaceSchema.safeParse(namespace)
  if (!parsed.success)
    throw engineRuntimeErrors.SETTINGS_NAMESPACE_REFUSED({namespace, reason: z.prettifyError(parsed.error)})
  return `${parsed.data}.json`
}

type SettingsFile = Awaited<ReturnType<typeof openSettingsFile>>

async function openSettingsFile(storage: Storage, key: string, generation: string, runtime: EngineRuntime) {
  const value = await readSaved(storage, key).catch((error: unknown) => {
    runtime.logInUnit(
      'settings.read',
      Log.warn('[core] a settings file is unreadable, starting empty until the next change', {key, cause: error}),
    )
    return {}
  })
  const state = createSharedState<SettingsSnapshot>({initialValue: {generation, version: 0, value}})
  const write = debounce(
    (snapshot: SettingsSnapshot) =>
      runtime.runOwnUnit(
        'settings.write',
        promiseInUnit(() => writeSaved(storage, key, snapshot.value, runtime)),
      ),
    WRITE_DEBOUNCE_MS,
  )
  state.on('updated', (snapshot) => write(snapshot))
  const settings: SettingsState = {
    read: async () => state.value(),
    set: async (name, next) => {
      state.mutate((draft) => {
        if (Object.hasOwn(draft.value, name) && Object.is(draft.value[name], next)) return
        draft.value[name] = next
        draft.version += 1
      })
      return state.value()
    },
    delete: async (name) => {
      state.mutate((draft) => {
        if (!Object.hasOwn(draft.value, name)) return
        Reflect.deleteProperty(draft.value, name)
        draft.version += 1
      })
      return state.value()
    },
    subscribe: async (listener) => state.on('updated', (snapshot) => listener(snapshot)),
  }
  return {
    ...settings,
    current: () => state.value(),
    async *changes(signal: AbortSignal | undefined): AsyncGenerator<SettingsSnapshot, void, void> {
      const relay = new EventEmitter()
      const stop = state.on('updated', () => relay.emit('updated'))
      try {
        const later = on(relay, 'updated', {signal})
        yield state.value()
        for await (const _ of later) yield state.value()
      } finally {
        stop()
      }
    },
    flush: async (): Promise<void> => {
      await write.flush()
    },
  }
}

async function readSaved(storage: Storage, key: string): Promise<Record<string, unknown>> {
  return SavedSettingsSchema.parse((await storage.getItem(key)) ?? {})
}

async function writeSaved(
  storage: Storage,
  key: string,
  value: Record<string, unknown>,
  runtime: EngineRuntime,
): Promise<void> {
  try {
    await storage.setItem(key, `${JSON.stringify(value, null, 2)}\n`)
  } catch (error) {
    runtime.logInUnit('settings.write', Log.error('[core] writing a settings file failed', {key, cause: error}))
  }
}
