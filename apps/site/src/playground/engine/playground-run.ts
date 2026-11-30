import {createMemoryHistory} from '@tanstack/react-router'
import type {ConcivSettingsInit, PluginEntry} from '@conciv/app'
import type {Plugin} from '@conciv/frontend-plugin-api'
import {builtins as pageBuiltins} from '@conciv/plugin-page/builtins'
import {GRAB_NOTE_ORIGIN, grabHref, type StoredGrab} from '@conciv/plugin-page/rpc'
import type {NoteComment} from '@conciv/types/chat-message-types'
import {OpaqueEngineRef, type EngineRef} from '@internal/frontend-defaults/engine-ref'
import shell from '@internal/frontend-defaults/package.json' with {type: 'json'}
import type {FakeBundle} from '@internal/test-utils'
import {playgroundScripts, type PlaygroundScriptId} from '../playground-scripts'
import type {PageEdit, PlaygroundPluginId, PlaygroundProgress, PlaygroundScript} from '../script'
import {projectVersion, shelf} from './demo-plugins'
import {createPlaygroundEngine, type PlaygroundRpc} from './play-script'
import {builtinBundle, createPageRpc, createTestRunnerRpc, testRunnerBundle} from './served-plugins'

export type PlaygroundRunOptions = {
  readonly script: PlaygroundScriptId
  readonly reducedMotion: boolean
  readonly page: () => Element | Document
  readonly editPage: (edit: PageEdit) => void
  readonly onProgress?: (progress: PlaygroundProgress) => void
}

export type PlaygroundRun = {
  readonly engine: EngineRef
  readonly plugins: readonly PluginEntry[]
  readonly settings: ConcivSettingsInit | undefined
  readonly ready: Promise<void>
  readonly start: (speed: number) => void
  readonly hold: () => void
  readonly resume: () => void
  readonly setSpeed: (speed: number) => void
  readonly stop: () => void
}

type Served = {readonly bundle: FakeBundle; readonly rpc: () => PlaygroundRpc}

const START = {launcher: '/', panel: '/panel/latest?open=true', quick: '/quick'} as const

const DOCKED: ConcivSettingsInit = {surface: 'dock', launcher: false}

const TAB_VIEWS: Readonly<Record<string, string>> = {Shelf: 'shelf:shelf', Tests: 'test-runner:tests'}

const PAGE_SELECTORS: Readonly<Record<string, string>> = {
  heading: 'h1,h2,h3,h4,h5,h6',
  button: 'button',
  link: 'a[href]',
}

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

function findPageElement(page: Element | Document, role: string, label: string): Element {
  const selector = PAGE_SELECTORS[role]
  const found =
    selector === undefined
      ? undefined
      : Array.from(page.querySelectorAll(selector)).find((element) => element.textContent.trim() === label)
  if (found === undefined) throw new Error(`the page shows no ${role} named ${label}`)
  return found
}

function grabElement(element: Element): StoredGrab {
  const {x, y, width, height} = element.getBoundingClientRect()
  const html = element.outerHTML
  return {text: html, source: null, rect: {x, y, width, height}, preview: {kind: 'dom', html, width, height}}
}

export function createPlaygroundRun(options: PlaygroundRunOptions): PlaygroundRun {
  const script = playgroundScripts[options.script]
  const served = servedPlugins(script)
  const pageRpc = createPageRpc()
  const history = createMemoryHistory({initialEntries: [START[script.screen]]})
  const grab = async (role: string, label: string): Promise<NoteComment> => {
    const stored = grabElement(findPageElement(options.page(), role, label))
    return {
      type: 'note',
      origin: GRAB_NOTE_ORIGIN,
      label: 'Grabbed element',
      title: 'Grabbed element',
      icon: 'crosshair',
      subject: `the grabbed element ${stored.text}`,
      comment: '',
      href: grabHref(pageRpc.save(stored)),
    }
  }
  const engine = createPlaygroundEngine({
    script,
    reducedMotion: options.reducedMotion,
    editPage: options.editPage,
    onProgress: options.onProgress ?? (() => undefined),
    bundles: [
      ...pageBuiltins.flatMap((builtin) => (builtin.server ? [builtinBundle(builtin.id)] : [])),
      ...served.map((plugin) => plugin.bundle),
    ],
    rpc: [pageRpc, ...served.map((plugin) => plugin.rpc())],
    version: shell.version,
    openTab: (sessionId, label) => {
      const view = TAB_VIEWS[label]
      if (view !== undefined) history.push(`/panel/${sessionId}/${view}?open=true`)
    },
    grab,
  })
  return {
    engine: OpaqueEngineRef.createInstance('v1', {apiBase: engine.apiBase, connection: engine.connection, history}),
    plugins: localPlugins(script),
    settings: script.screen === 'launcher' ? undefined : DOCKED,
    ready: engine.ready,
    start: (speed) => {
      engine.setSpeed(speed)
      engine.play().catch((error: unknown) => console.error('[playground] the script stopped', error))
    },
    hold: engine.hold,
    resume: engine.resume,
    setSpeed: engine.setSpeed,
    stop: engine.dispose,
  }
}
