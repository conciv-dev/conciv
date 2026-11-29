import {createRoot} from 'react-dom/client'
import {createMemoryHistory} from '@tanstack/react-router'
import type {PluginEntry} from '@conciv/app'
import {builtins as pageBuiltins} from '@conciv/plugin-page/builtins'
import type {Plugin} from '@conciv/frontend-plugin-api'
import {ConcivWidget} from '@conciv/react'
import shell from '@internal/frontend-defaults/package.json' with {type: 'json'}
import {playgroundScripts} from '../playground-scripts'
import type {PlaygroundPluginId, PlaygroundScript} from '../script'
import type {StartPlayground} from '../shell-api'
import {projectVersion, shelf} from './demo-plugins'
import type {FakeBundle} from '@internal/test-utils'
import {createPlaygroundEngine, type PlaygroundRpc} from './play-script'
import {builtinBundle, createPageRpc, createTestRunnerRpc, testRunnerBundle} from './served-plugins'

const START = {launcher: '/', panel: '/panel/latest?open=true', quick: '/quick'} as const

type Served = {readonly bundle: FakeBundle; readonly rpc: () => PlaygroundRpc}

const SERVED: Partial<Record<PlaygroundPluginId, Served>> = {
  'test-runner': {bundle: testRunnerBundle, rpc: createTestRunnerRpc},
}

const LOCAL: Partial<Record<PlaygroundPluginId, Plugin.Setup>> = {
  'project-version': projectVersion,
  shelf,
}

function localPlugins(script: PlaygroundScript): readonly PluginEntry[] {
  return script.plugins.flatMap((id): PluginEntry[] => {
    const setup = LOCAL[id]
    return setup === undefined ? [] : [[{id, windowEntry: async () => ({default: setup})}, {}]]
  })
}

function servedPlugins(script: PlaygroundScript): readonly Served[] {
  return script.plugins.flatMap((id) => {
    const served = SERVED[id]
    return served === undefined ? [] : [served]
  })
}

function readWidgetRoot(host: HTMLElement): ShadowRoot | undefined {
  return host.querySelector('[data-conciv-root]')?.shadowRoot ?? undefined
}

function widgetRoot(host: HTMLElement, signal: AbortSignal): Promise<ShadowRoot> {
  const mounted = Promise.withResolvers<ShadowRoot>()
  const observer = new MutationObserver(() => {
    const root = readWidgetRoot(host)
    if (root === undefined) return
    observer.disconnect()
    mounted.resolve(root)
  })
  observer.observe(host, {childList: true, subtree: true})
  signal.addEventListener('abort', () => observer.disconnect(), {once: true})
  return mounted.promise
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
  const served = servedPlugins(script)
  const lifetime = new AbortController()
  const mounted = widgetRoot(options.host, lifetime.signal)
  const engine = createPlaygroundEngine({
    script,
    reducedMotion: options.reducedMotion,
    editPage: options.editPage,
    onProgress: options.onProgress ?? (() => undefined),
    bundles: [
      ...pageBuiltins.flatMap((builtin) => (builtin.server ? [builtinBundle(builtin.id)] : [])),
      ...served.map((plugin) => plugin.bundle),
    ],
    rpc: [createPageRpc(), ...served.map((plugin) => plugin.rpc())],
    version: shell.version,
    widgetRoot: mounted,
  })
  const root = createRoot(options.host)
  root.render(
    <ConcivWidget
      engine={{apiBase: engine.apiBase, connection: engine.connection}}
      plugins={localPlugins(script)}
      history={createMemoryHistory({initialEntries: [START[script.screen]]})}
    />,
  )
  engine.ready
    .then(() => mounted)
    .then(settled)
    .then(() => options.onReady?.())
    .catch((error: unknown) => console.error('[playground] the widget did not get ready', error))
  return {
    stop: () => {
      lifetime.abort()
      root.unmount()
      engine.dispose()
    },
    hold: engine.hold,
    resume: engine.resume,
    setSpeed: engine.setSpeed,
    start: (speed) => {
      engine.setSpeed(speed)
      engine.play().catch((error: unknown) => console.error('[playground] the script stopped', error))
    },
  }
}
