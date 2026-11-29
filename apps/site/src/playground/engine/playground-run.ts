import {createMemoryHistory, type RouterHistory} from '@tanstack/react-router'
import type {PluginEntry} from '@conciv/app'
import type {EngineBinding} from '@conciv/client'
import type {Plugin} from '@conciv/frontend-plugin-api'
import {builtins as pageBuiltins} from '@conciv/plugin-page/builtins'
import {GRAB_NOTE_ORIGIN, grabHref, type StoredGrab} from '@conciv/plugin-page/rpc'
import type {NoteComment} from '@conciv/types/chat-message-types'
import shell from '@internal/frontend-defaults/package.json' with {type: 'json'}
import type {FakeBundle} from '@internal/test-utils'
import {playgroundScripts, type PlaygroundScriptId} from '../playground-scripts'
import type {GrabTarget, PageEdit, PlaygroundPluginId, PlaygroundProgress, PlaygroundScript} from '../script'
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
  readonly engine: EngineBinding
  readonly history: RouterHistory
  readonly plugins: readonly PluginEntry[]
  readonly ready: Promise<void>
  readonly start: (speed: number) => void
  readonly hold: () => void
  readonly resume: () => void
  readonly setSpeed: (speed: number) => void
  readonly stop: () => void
}

type Served = {readonly bundle: FakeBundle; readonly rpc: () => PlaygroundRpc}

const START = {launcher: '/', panel: '/panel/latest?open=true', quick: '/quick'} as const

const PAGE_SELECTORS: Readonly<Record<GrabTarget['role'], string>> = {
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

function findPageElement(page: Element | Document, target: GrabTarget): Element {
  const found = Array.from(page.querySelectorAll(PAGE_SELECTORS[target.role])).find(
    (element) => element.textContent.trim() === target.label,
  )
  if (found === undefined) throw new Error(`the page shows no ${target.role} named ${target.label}`)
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
  const grab = async (target: GrabTarget): Promise<NoteComment> => {
    const stored = grabElement(findPageElement(options.page(), target))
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
    openTab: (sessionId, tab) => history.push(`/panel/${sessionId}/${tab.plugin}:${tab.panel}?open=true`),
    grab,
  })
  return {
    engine: {apiBase: engine.apiBase, connection: engine.connection},
    history,
    plugins: localPlugins(script),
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
