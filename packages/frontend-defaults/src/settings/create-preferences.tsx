import {type QueryClient, createClientSettings, useQuery} from '@conciv/client'
import {createEffect, createMemo, onCleanup, type JSX} from 'solid-js'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {
  PreferencesContext,
  useAppData,
  useAppQueryClient,
  useEngine,
  useEnvironment,
  useSettings,
} from '../app/context.js'
import {applySchemeClass, applySkinClass, createHostTheme} from '../lib/color-scheme.js'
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
  const layer = (scope: SettingsScope): Record<string, unknown> => {
    const snapshot = snapshots[scope]
    return snapshot.isPending ? {} : (snapshot.data?.value ?? {})
  }
  const has = (scope: SettingsScope, key: string, entry?: string) => {
    const value = layer(scope)[key]
    if (entry === undefined) return Object.hasOwn(layer(scope), key)
    return typeof value === 'object' && value !== null && Object.hasOwn(value, entry)
  }
  const applied = createMemo(() => mergeSettings(layer('project'), layer('global')))
  return {
    status: (): 'pending' | 'error' | 'success' => {
      if (snapshots.project.isPending || snapshots.global.isPending) return 'pending'
      return snapshots.project.data && snapshots.global.data ? 'success' : 'error'
    },
    retry: () => {
      void snapshots.project.refetch()
      void snapshots.global.refetch()
    },
    applied,
    shown: (scope: SettingsScope) => (scope === 'project' ? applied() : layer('global')),
    fallthrough: (scope: SettingsScope) => (scope === 'project' ? layer('global') : {}),
    note: (scope: SettingsScope, key: string, entry?: string): string | undefined => {
      if (scope === 'global') return has('project', key, entry) ? NOTES.global : undefined
      return !has('project', key, entry) && has('global', key, entry) ? NOTES.project : undefined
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

function createPreferences(options: PreferencesOptions): PreferencesApi {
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

export function PreferencesProvider(props: {children: JSX.Element}): JSX.Element {
  const engine = useEngine()
  const following = new AbortController()
  onCleanup(() => following.abort())
  const preferences = createPreferences({
    settings: createClientSettings(engine.rpc, 'conciv', following.signal, useLog()),
    data: useAppData(),
    queryClient: useAppQueryClient(),
    connected: engine.connected,
    host: useSettings(),
  })
  const rootNode = useEnvironment().rootNode
  const host = rootNode instanceof ShadowRoot ? rootNode.host : undefined
  const theme = createHostTheme(host, preferences.stored)
  createEffect(() => {
    if (host === undefined) return
    applySchemeClass(host, theme().scheme)
    applySkinClass(host, theme().skin)
  })
  return <PreferencesContext.Provider value={{preferences, theme}}>{props.children}</PreferencesContext.Provider>
}
