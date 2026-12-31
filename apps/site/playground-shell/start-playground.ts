import {render} from 'solid-js/web'
import {createComponent} from 'solid-js'
import {projectVersion, shelf} from './demo-plugins'
import type {FakeBundle} from '@internal/test-utils'
import type {Plugin} from '@conciv/frontend-plugin-api'
import {WidgetDrive} from '@conciv/protocol/simulation'
import {createPanelProxy} from '@conciv/protocol/widget'
import {createMemoryHistory} from '@tanstack/solid-router'
import type {StartPlayground} from '../src/playground/shell-api'
import {compose, type Entry} from '@conciv/frontend-plugin-api/host'
import {playgroundScripts} from '../src/playground/playground-scripts'
import {builtins as pageBuiltins} from '@internal/plugin-page/builtins'
import {createPlaygroundEngine, type PlaygroundRpc} from './play-script'
import {builtins as terminalBuiltins} from '@internal/plugin-terminal/builtins'
import shell from '@internal/frontend-defaults/package.json' with {type: 'json'}
import type {PlaygroundPluginId, PlaygroundScript} from '../src/playground/script'
import {builtinBundle, createPageRpc, createTestRunnerRpc, testRunnerBundle} from './served-plugins'
import {type BuiltinPlugins, type ComposedPlugin, ConcivApp, type Platform} from '@internal/frontend-defaults'

type Builtin = {
  readonly id: string
  readonly plugin: Plugin.Definition
  readonly server?: boolean
  readonly toolGroup?: NonNullable<BuiltinPlugins['toolGroups']>[number]
}

type LocalPlugin = {readonly id: string; readonly plugin: Plugin.Definition}

const START = {launcher: '/', panel: '/panel?open=true', quick: '/quick'} as const

const DOCKED = {surface: 'dock', launcher: false} as const

type Served = {readonly bundle: FakeBundle; readonly rpc: () => PlaygroundRpc}

const SERVED: Partial<Record<PlaygroundPluginId, Served>> = {
  'test-runner': {bundle: testRunnerBundle, rpc: createTestRunnerRpc},
}

const LOCAL: Partial<Record<PlaygroundPluginId, LocalPlugin>> = {
  'project-version': {id: 'project-version', plugin: projectVersion},
  shelf: {id: 'shelf', plugin: shelf},
}

function staticEntry({id, plugin: {setup, ...declarations}}: Builtin): Entry {
  return {...declarations, id, windowEntry: setup && (() => Promise.resolve({default: setup}))}
}

async function loadDrive(onStarted: () => void): Promise<{default: Plugin.Setup}> {
  const drive = await import('@internal/frontend-defaults/drive')
  return {
    default: (ctx) => {
      const cleanup = drive.default(ctx)
      onStarted()
      return cleanup
    },
  }
}

function shellBuiltins(onDriveStarted: () => void): BuiltinPlugins {
  const plugins: readonly Builtin[] = [...terminalBuiltins, ...pageBuiltins]
  const drive = compose({[WidgetDrive.id]: {windowEntry: () => loadDrive(onDriveStarted)}})
  return {
    entries: [...plugins.map(staticEntry), ...drive],
    serverBuiltins: [...plugins.flatMap((plugin) => (plugin.server === true ? [plugin.id] : [])), WidgetDrive.id],
    toolGroups: plugins.flatMap((plugin) => (plugin.toolGroup ? [{...plugin.toolGroup, plugin: plugin.id}] : [])),
  }
}

function localPlugins(script: PlaygroundScript): readonly ComposedPlugin[] {
  return script.plugins
    .flatMap((id) => {
      const local = LOCAL[id]
      return local === undefined ? [] : staticEntry(local)
    })
    .map((entry) => [entry, {}] as const)
}

function servedPlugins(script: PlaygroundScript): readonly Served[] {
  return script.plugins.flatMap((id) => {
    const served = SERVED[id]
    return served === undefined ? [] : [served]
  })
}

const QUICK_HEIGHT_KEY = 'conciv-qt-height'

const QUICK_HEIGHT_SHARE = 0.8

function readQuickHeight(): string | null {
  try {
    return localStorage.getItem(QUICK_HEIGHT_KEY)
  } catch {
    return null
  }
}

function writeQuickHeight(value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(QUICK_HEIGHT_KEY)
    else localStorage.setItem(QUICK_HEIGHT_KEY, value)
  } catch {
    return
  }
}

function seedQuickHeight(script: PlaygroundScript, host: HTMLElement): VoidFunction {
  const seeded = String(Math.round(host.clientHeight * QUICK_HEIGHT_SHARE))
  if (script.screen !== 'quick' || seeded === '0') return () => undefined
  const reader = readQuickHeight()
  writeQuickHeight(seeded)
  const restored = new AbortController()
  const restore = (): void => {
    restored.abort()
    if (readQuickHeight() === seeded) writeQuickHeight(reader)
  }
  window.addEventListener('pagehide', restore, {signal: restored.signal})
  return restore
}

function placeHost(host: HTMLElement): ShadowRoot {
  host.setAttribute('data-conciv-root', '')
  return host.shadowRoot ?? host.attachShadow({mode: 'open'})
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()))
}

async function settled(root: ShadowRoot): Promise<void> {
  await nextFrame()
  const finite = root
    .getAnimations()
    .filter((animation) => animation.effect?.getComputedTiming().endTime !== Number.POSITIVE_INFINITY)
  await Promise.allSettled(finite.map((animation) => animation.finished))
}

export const startPlayground: StartPlayground = (options) => {
  const script = playgroundScripts[options.script]
  const driveStarted = Promise.withResolvers<void>()
  const builtins = shellBuiltins(driveStarted.resolve)
  const served = servedPlugins(script)
  const restoreQuickHeight = seedQuickHeight(script, options.host)
  const root = placeHost(options.host)
  const engine = createPlaygroundEngine({
    script,
    editPage: options.editPage,
    onProgress: options.onProgress ?? (() => undefined),
    bundles: [...(builtins.serverBuiltins ?? []).map(builtinBundle), ...served.map((plugin) => plugin.bundle)],
    rpc: [createPageRpc(), ...served.map((plugin) => plugin.rpc())],
    version: shell.version,
    widgetRoot: root,
    driveStarted: driveStarted.promise,
    withFocus: options.withFocus ?? ((_signal, run) => run()),
  })
  const container = document.createElement('div')
  const platform: Platform = {
    engine: {kind: 'given', connect: (page) => ({apiBase: engine.apiBase, connection: engine.connect(page)})},
    id: 'conciv',
    tab: 'fresh',
    navigation: {history: createMemoryHistory({initialEntries: [START[script.screen]]})},
    host: {kind: 'shadow', root},
    ...(script.screen === 'launcher' ? {} : {settings: DOCKED}),
    plugins: localPlugins(script),
    builtins,
    panel: createPanelProxy(),
  }
  platform.panel.ready
    .then(() => engine.ready)
    .then(() => settled(root))
    .then(() => options.onReady?.())
    .catch((error: unknown) => options.onFailure?.(error))
    .finally(restoreQuickHeight)
  const hostRouter = window.__TSR_ROUTER__
  const dispose = render(() => createComponent(ConcivApp, {platform}), container)
  window.__TSR_ROUTER__ = hostRouter
  return {
    stop: () => {
      restoreQuickHeight()
      dispose()
      root.replaceChildren()
      engine.dispose()
      window.__TSR_ROUTER__ = hostRouter
    },
    hold: engine.hold,
    resume: engine.resume,
    setSpeed: engine.setSpeed,
    start: (speed, from) => {
      engine.setSpeed(speed)
      engine.play(from).catch((error: unknown) => options.onFailure?.(error))
    },
  }
}
