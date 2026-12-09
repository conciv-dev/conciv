import {type QueryClient, useQuery} from '@conciv/client'
import {createMemo} from 'solid-js'
import {isEqual, pickBy} from 'es-toolkit'
import {type Settings, mergeSettings} from '@conciv/client'
import {type SettingsScope} from '@conciv/protocol'
import {effectiveLogs, type EffectiveLogs} from '@conciv/types/config-types'
import type {AppData} from '../data/app-data.js'
import type {ConcivSettings, Launcher} from '../data/settings.js'
import {
  PreferencesSchema,
  SHORTCUT_DEFAULTS,
  type LauncherChoice,
  type Preferences,
  type PreferencesApi,
  type ShortcutCommand,
} from './preferences-schema.js'

type SettingsLayersOptions = {
  data: AppData
  queryClient: QueryClient
  connected: () => boolean
  namespace: string
}

const NOTES: Record<SettingsScope, string> = {project: 'From all projects', global: 'This project overrides it'}

function createSettingsLayers(options: SettingsLayersOptions) {
  const follow = (scope: SettingsScope) =>
    useQuery(
      () => ({
        ...options.data.utils.settings.changes.liveOptions({
          input: {scope, namespace: options.namespace},
        }),
        enabled: options.connected(),
      }),
      () => options.queryClient,
    )
  const snapshots = {project: follow('project'), global: follow('global')}
  const defaults = useQuery(
    () => ({...options.data.utils.settings.defaults.queryOptions(), enabled: options.connected()}),
    () => options.queryClient,
  )
  const layer = (scope: SettingsScope): Record<string, unknown> => {
    const snapshot = snapshots[scope]
    return snapshot.isPending ? {} : (snapshot.data?.value ?? {})
  }
  const configured = (): Record<string, unknown> => ({...defaults.data})
  const has = (scope: SettingsScope, key: string, entry?: string) => {
    const value = layer(scope)[key]
    if (entry === undefined) return Object.hasOwn(layer(scope), key)
    return typeof value === 'object' && value !== null && Object.hasOwn(value, entry)
  }
  const globalOverConfig = createMemo(() => mergeSettings(layer('global'), configured()))
  const applied = createMemo(() => mergeSettings(layer('project'), globalOverConfig()))
  const queries = [snapshots.project, snapshots.global, defaults]
  return {
    status: (): 'pending' | 'error' | 'success' => {
      if (queries.some((query) => query.isPending)) return 'pending'
      return queries.every((query) => query.data) ? 'success' : 'error'
    },
    retry: () => {
      for (const query of queries) void query.refetch()
    },
    applied,
    shown: (scope: SettingsScope) => (scope === 'project' ? applied() : globalOverConfig()),
    fallthrough: (scope: SettingsScope) => (scope === 'project' ? globalOverConfig() : configured()),
    note: (scope: SettingsScope, key: string, entry?: string): string | undefined => {
      if (has('project', key, entry)) return scope === 'global' ? NOTES.global : undefined
      if (has('global', key, entry)) return scope === 'project' ? NOTES.project : undefined
      return entry === undefined && configured()[key] !== undefined ? `From ${key} in the conciv config` : undefined
    },
  }
}

const HOST_LOCK = {
  launcher: 'Set in conciv({launcher}) by this project.',
  openOnLoad: 'Set in conciv({defaultOpen}) by this project.',
}

type LogKey = 'logLevel' | 'logRedact'

const LOG_SIDE: Record<LogKey, 'level' | 'redact'> = {logLevel: 'level', logRedact: 'redact'}

const ENV_LOCK: Record<LogKey, string> = {
  logLevel: 'Set by CONCIV_LOG_LEVEL where the engine runs.',
  logRedact: 'Set by CONCIV_LOG_REDACT where the engine runs.',
}

const CONFIG_NOTE: Record<LogKey, string> = {
  logLevel: 'From logLevel in the conciv config',
  logRedact: 'From logRedact in the conciv config',
}

function isLogKey(key: string): key is LogKey {
  return key === 'logLevel' || key === 'logRedact'
}

function pinnedLogs(logs: EffectiveLogs | undefined) {
  return {
    level: logs?.from.level === 'env' ? logs.level : undefined,
    redact: logs?.from.redact === 'env' ? logs.redact : undefined,
  }
}

function envLock(key: LogKey, logs: EffectiveLogs | undefined): string | undefined {
  return pinnedLogs(logs)[LOG_SIDE[key]] === undefined ? undefined : ENV_LOCK[key]
}

function configNote(key: LogKey, own: Preferences, logs: EffectiveLogs | undefined): string | undefined {
  const side = LOG_SIDE[key]
  const fromConfig = own[key] === undefined && pinnedLogs(logs)[side] === undefined
  return fromConfig && logs?.config[side] !== undefined ? CONFIG_NOTE[key] : undefined
}

function hostLock(key: 'launcher' | 'openOnLoad', host: ConcivSettings): string | undefined {
  const fromHost = key === 'launcher' ? host.fromHost.launcher : host.fromHost.defaultOpen
  return fromHost ? HOST_LOCK[key] : undefined
}

function withLogs(preferences: Preferences, logs: EffectiveLogs | undefined): Preferences {
  const shown = effectiveLogs({
    env: pinnedLogs(logs),
    project: {logLevel: preferences.logLevel, logRedact: preferences.logRedact},
    global: {},
    config: logs?.config ?? {},
  })
  return {...preferences, logLevel: shown.level, logRedact: shown.redact}
}

type PreferencesOptions = {
  settings: Settings
  data: AppData
  queryClient: QueryClient
  connected: () => boolean
  host: ConcivSettings
}

function launcherChoice(launcher: Launcher): LauncherChoice {
  if (launcher === false) return 'hidden'
  return launcher
}

export function createPreferences(options: PreferencesOptions): PreferencesApi {
  const layers = createSettingsLayers({
    data: options.data,
    queryClient: options.queryClient,
    connected: options.connected,
    namespace: 'conciv',
  })
  const logs = useQuery(
    () => ({...options.data.utils.logs.level.liveOptions(), enabled: options.connected()}),
    () => options.queryClient,
  )
  const stored = createMemo(() => PreferencesSchema.parse(layers.applied()))
  const global = createMemo(() => PreferencesSchema.parse(layers.shown('global')))
  const own = (scope: SettingsScope) => (scope === 'project' ? stored() : global())
  const shown = (scope: SettingsScope) => withLogs(own(scope), logs.data)

  const hostHotkeys = (command: ShortcutCommand): string[] | null =>
    command === 'quickTerminal' ? options.host.quickTerminal.hotkeys : null
  return {
    stored,
    shown,
    note: (scope, key, entry) =>
      layers.note(scope, key, entry) ?? (isLogKey(key) ? configNote(key, own(scope), logs.data) : undefined),
    status: layers.status,
    retry: layers.retry,
    launcher: () => (options.host.fromHost.launcher ? launcherChoice(options.host.launcher) : stored().launcher),
    openOnLoad: () => (options.host.fromHost.defaultOpen ? options.host.defaultOpen : stored().openOnLoad),
    lock: (key) => (isLogKey(key) ? envLock(key, logs.data) : hostLock(key, options.host)),
    shortcut: (command, scope = 'project') =>
      hostHotkeys(command) ?? shown(scope).commandShortcuts[command] ?? SHORTCUT_DEFAULTS[command],
    shortcutLock: (command) =>
      QUICK_COMMANDS.includes(command) ? shortcutLockReason(options.host, hostHotkeys(command)) : undefined,
    write: (scope, key, value) => {
      const store = options.settings[scope]
      const below = PreferencesSchema.parse(layers.fallthrough(scope))
      if (key === 'commandShortcuts') {
        const own = ownShortcuts(value, below.commandShortcuts)
        return isEqual(own, {}) ? store.delete(key) : store.set(key, own)
      }
      return isEqual(value, below[key]) ? store.delete(key) : store.set(key, value)
    },
    reset: async (scope, keys) => {
      await Promise.all(keys.map((key) => options.settings[scope].delete(key)))
    },
    clear: async (scope) => {
      const all = await options.settings[scope].all()
      await Promise.all(Object.keys(all).map((key) => options.settings[scope].delete(key)))
    },
  }
}

function ownShortcuts(value: unknown, below: Preferences['commandShortcuts']): Preferences['commandShortcuts'] {
  return pickBy(
    PreferencesSchema.shape.commandShortcuts.parse(value),
    (keys, command) => !isEqual(keys, below[command] ?? SHORTCUT_DEFAULTS[command]),
  )
}

const QUICK_COMMANDS: readonly ShortcutCommand[] = ['quickTerminal', 'quickNewPane']

function shortcutLockReason(host: ConcivSettings, hotkeys: string[] | null): string | undefined {
  if (!host.quickTerminal.enabled) return 'The quick terminal is turned off in conciv({quickTerminal: false}).'
  if (hotkeys) return 'Set in conciv({quickTerminal: {hotkey}}) by this project.'
  return undefined
}
