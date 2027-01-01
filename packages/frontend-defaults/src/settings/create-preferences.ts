import {createMemo} from 'solid-js'
import {isEqual, pickBy} from 'es-toolkit'
import {useQuery} from '@conciv/client/solid'
import type {QueryUtils} from '@conciv/client'
import {latest, type Settings} from '@conciv/client'
import type {ConcivSettings, Launcher} from '../data/settings.js'
import {type SettingsScope, type SettingsSnapshot} from '@conciv/protocol'
import {effectiveLogs, type EffectiveLogs} from '@conciv/types/config-types'
import {decodePreferences, foldCommandShortcuts} from '@conciv/types/preferences'
import type {PreferenceKey, Preferences, PreferenceValue} from '@conciv/types/preferences'
import {
  type LauncherChoice,
  type PreferencesApi,
  SHORTCUT_DEFAULTS,
  type ShortcutCommand,
} from './preferences-schema.js'

type SettingsLayersOptions = {
  utils: QueryUtils
  connected: () => boolean
  namespace: string
}

const NOTES: Record<SettingsScope, string> = {project: 'From all projects', global: 'This project overrides it'}

function createSettingsLayers(options: SettingsLayersOptions) {
  const follow = (scope: SettingsScope) =>
    useQuery(() => ({
      ...options.utils.settings.changes.liveOptions({
        input: {scope, namespace: options.namespace},
      }),
      enabled: options.connected(),
      select: (snapshot: SettingsSnapshot) => ({
        stored: snapshot.value,
        preferences: decodePreferences(snapshot.value),
      }),
    }))
  const snapshots = {project: follow('project'), global: follow('global')}
  const layer = (scope: SettingsScope): Record<string, unknown> => {
    const snapshot = snapshots[scope]
    return snapshot.isPending ? {} : (snapshot.data?.stored ?? {})
  }
  const decoded = (scope: SettingsScope): Preferences => {
    const snapshot = snapshots[scope]
    return snapshot.isPending ? {} : (snapshot.data?.preferences ?? {})
  }
  const has = (scope: SettingsScope, key: string, entry?: string) => {
    const value = layer(scope)[key]
    if (entry === undefined) return Object.hasOwn(layer(scope), key)
    return typeof value === 'object' && value !== null && Object.hasOwn(value, entry)
  }
  const allLayers = createMemo(() => [decoded('global'), decoded('project')])
  const projectLayers = createMemo(() => [decoded('global'), decoded('project')])
  const globalLayers = createMemo(() => [decoded('global')])
  return {
    status: (): 'pending' | 'error' | 'success' => {
      if (snapshots.project.isPending || snapshots.global.isPending) return 'pending'
      return snapshots.project.data && snapshots.global.data ? 'success' : 'error'
    },
    retry: () => {
      void snapshots.project.refetch()
      void snapshots.global.refetch()
    },
    all: allLayers,
    scope: (scope: SettingsScope) => (scope === 'project' ? projectLayers() : globalLayers()),
    below: (scope: SettingsScope): readonly Preferences[] => (scope === 'project' ? globalLayers() : []),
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

function configNote(key: LogKey, logs: EffectiveLogs | undefined): string | undefined {
  const side = LOG_SIDE[key]
  const fromConfig = pinnedLogs(logs)[side] === undefined && logs?.config[side] !== undefined
  return fromConfig ? CONFIG_NOTE[key] : undefined
}

function hostLock(key: 'launcher' | 'openOnLoad', host: ConcivSettings): string | undefined {
  const fromHost = key === 'launcher' ? host.fromHost.launcher : host.fromHost.defaultOpen
  return fromHost ? HOST_LOCK[key] : undefined
}

type PreferencesOptions = {
  settings: Settings
  utils: QueryUtils
  connected: () => boolean
  host: ConcivSettings
}

function launcherChoice(launcher: Launcher): LauncherChoice {
  if (launcher === false) return 'hidden'
  return launcher
}

export function createPreferences(options: PreferencesOptions): PreferencesApi {
  const layers = createSettingsLayers({
    utils: options.utils,
    connected: options.connected,
    namespace: 'conciv',
  })
  const logs = useQuery(() => ({...options.utils.logs.level.liveOptions(), enabled: options.connected()}))
  const own = <Key extends PreferenceKey>(scope: SettingsScope, key: Key) => latest(layers.scope(scope), key)
  const read = <Key extends PreferenceKey>(key: Key) => latest(layers.all(), key)
  const effective = (scope: SettingsScope): Preferences => {
    const shown = effectiveLogs({
      env: pinnedLogs(logs.data),
      project: {logLevel: own(scope, 'logLevel'), logRedact: own(scope, 'logRedact')},
      global: {},
      config: logs.data?.config ?? {},
    })
    return {logLevel: shown.level, logRedact: shown.redact}
  }
  const shortcuts = (scope: SettingsScope): Preferences => ({
    commandShortcuts: foldCommandShortcuts(layers.scope(scope)),
  })
  const shown = <Key extends PreferenceKey>(scope: SettingsScope, key: Key) => {
    if (isLogKey(key)) return latest([effective(scope)], key)
    if (key === 'commandShortcuts') return latest([shortcuts(scope)], key)
    return own(scope, key)
  }

  const hostHotkeys = (command: ShortcutCommand): string[] | null =>
    command === 'quickTerminal' ? options.host.quickTerminal.hotkeys : null
  return {
    read,
    shown,
    note: (scope, key, entry) =>
      layers.note(scope, key, entry) ??
      (isLogKey(key) && own(scope, key) === undefined ? configNote(key, logs.data) : undefined),
    status: layers.status,
    retry: layers.retry,
    launcher: () => (options.host.fromHost.launcher ? launcherChoice(options.host.launcher) : read('launcher')),
    openOnLoad: () => (options.host.fromHost.defaultOpen ? options.host.defaultOpen : read('openOnLoad')),
    lock: (key) => (isLogKey(key) ? envLock(key, logs.data) : hostLock(key, options.host)),
    shortcut: (command, scope = 'project') =>
      hostHotkeys(command) ?? shown(scope, 'commandShortcuts')[command] ?? SHORTCUT_DEFAULTS[command],
    shortcutLock: (command) =>
      QUICK_COMMANDS.includes(command) ? shortcutLockReason(options.host, hostHotkeys(command)) : undefined,
    write: (scope, key, value) => {
      const store = options.settings[scope]
      const below = layers.below(scope)
      if (key === 'commandShortcuts') {
        const kept = ownShortcuts(value, foldCommandShortcuts(below))
        return isEqual(kept, {}) ? store.delete(key) : store.set(key, kept)
      }
      return isEqual(value, latest(below, key)) ? store.delete(key) : store.set(key, value)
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

function ownShortcuts(value: unknown, below: PreferenceValue<'commandShortcuts'>): PreferenceValue<'commandShortcuts'> {
  return pickBy(
    latest([decodePreferences({commandShortcuts: value})], 'commandShortcuts'),
    (keys, command) => !isEqual(keys, below[command] ?? SHORTCUT_DEFAULTS[command]),
  )
}

const QUICK_COMMANDS: readonly ShortcutCommand[] = ['quickTerminal', 'quickNewPane']

function shortcutLockReason(host: ConcivSettings, hotkeys: string[] | null): string | undefined {
  if (!host.quickTerminal.enabled) return 'The quick terminal is turned off in conciv({quickTerminal: false}).'
  if (hotkeys) return 'Set in conciv({quickTerminal: {hotkey}}) by this project.'
  return undefined
}
