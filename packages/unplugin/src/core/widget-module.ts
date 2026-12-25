import {DOCK_REVEAL_EVENT} from '@conciv/types/event-bus'
import {MAGIC_LINK_PARAM} from '@conciv/protocol/magic-link'
import {existsSync} from 'node:fs'
import {dirname, join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {WIDGET_START_SPECIFIER} from './nextjs.js'
import {unpluginErrors} from '@conciv/errors'

export const WIDGET_ROUTE = '/@conciv/widget.js'
export const WIDGET_DOCK_ROUTE = '/@conciv/widget-dock.js'
export const PRELUDE_ROUTE = '/@conciv/prelude.js'

const WIDGET_RESOLVED_ID = '\0conciv-widget'
const WIDGET_DOCK_RESOLVED_ID = '\0conciv-widget-dock'
const PRELUDE_RESOLVED_ID = '\0conciv-prelude'

const DOCK_SCRIPT_SELECTOR = `script[src*="${WIDGET_DOCK_ROUTE}"]`

const HOST_WIDGET_SETTINGS = [
  `function hostWidgetSettings() {`,
  `  try {`,
  `    const parsed = JSON.parse(document.querySelector('meta[name="conciv-widget"]')?.content ?? '{}')`,
  `    return typeof parsed === 'object' && parsed !== null ? parsed : {}`,
  `  } catch {`,
  `    return {}`,
  `  }`,
  `}`,
]

function pageMount(logRedact: boolean): string[] {
  return [
    `if (typeof document !== 'undefined' && !document.querySelector(${JSON.stringify(DOCK_SCRIPT_SELECTOR)}))`,
    `  mountConciv(document.body, {id: 'conciv', logRedact: ${JSON.stringify(logRedact)}})`,
  ]
}

function dockRenderer(logRedact: boolean): string[] {
  return [
    `export default function concivDockRenderer(context) {`,
    `  const entry = context.current`,
    `  const settings = {...hostWidgetSettings(), launcher: false, defaultOpen: true, surface: 'dock'}`,
    `  const engineToken = () => context.rpc.call('conciv:engine-token')`,
    `  let mounted`,
    `  const setInert = (inert) => {`,
    `    if (entry.domElements.panel) entry.domElements.panel.inert = inert`,
    `  }`,
    `  const mount = (panel) => {`,
    `    panel.inert = !entry.isActive`,
    `    mounted?.unmount()`,
    `    mounted = mountConciv(panel, {id: 'conciv', settings, engineToken, logRedact: ${JSON.stringify(logRedact)}})`,
    `  }`,
    `  entry.events.on('entry:activated', () => setInert(false))`,
    `  entry.events.on('entry:deactivated', () => setInert(true))`,
    `  window.addEventListener(${JSON.stringify(DOCK_REVEAL_EVENT)}, (event) => {`,
    `    if (entry.isActive) return`,
    `    event.preventDefault()`,
    `    void context.docks.switchEntry(entry.entryMeta.id)`,
    `  })`,
    `  entry.events.on('dom:panel:mounted', mount)`,
    `  if (entry.domElements.panel) mount(entry.domElements.panel)`,
    `}`,
  ]
}

export type WidgetModuleOptions = {
  readonly apiBase: string | undefined
  readonly embedEntry: string
  readonly logRedact: boolean
}

function widgetModuleSource(surface: 'page' | 'dock', options: WidgetModuleOptions): string {
  const apiBaseLine =
    options.apiBase === undefined
      ? []
      : [`if (typeof window !== 'undefined') window.__CONCIV_API_BASE__ ??= ${JSON.stringify(options.apiBase)}`]
  return [
    `import {mountConciv} from ${JSON.stringify(options.embedEntry)}`,
    ...apiBaseLine,
    ...(surface === 'dock'
      ? [...HOST_WIDGET_SETTINGS, ...dockRenderer(options.logRedact)]
      : pageMount(options.logRedact)),
    '',
  ].join('\n')
}

function magicLinkConsumer(): string[] {
  const param = JSON.stringify(MAGIC_LINK_PARAM)
  return [
    `  const fragmentParts = (hash) => {`,
    `    const fragment = hash.replace(/^#/, '')`,
    `    const queryAt = fragment.indexOf('?')`,
    `    const route = queryAt === -1 ? '' : fragment.slice(0, queryAt + 1)`,
    `    return [route, fragment.slice(route.length).split('&')]`,
    `  }`,
    `  const consumeMagicLinkCode = () => {`,
    `    try {`,
    `      const url = new URL(location.href)`,
    `      const [route, parts] = fragmentParts(url.hash)`,
    `      const found = parts.find((part) => part.split('=')[0] === ${param})`,
    `      const code = found === undefined ? undefined : found.slice(${MAGIC_LINK_PARAM.length + 1}) || undefined`,
    `      if (code === undefined) return undefined`,
    `      const kept = parts.filter((part) => part !== found).join('&')`,
    `      url.hash = kept === '' ? route.slice(0, -1) : route + kept`,
    `      history.replaceState(history.state, '', url.href)`,
    `      return code`,
    `    } catch {`,
    `      return undefined`,
    `    }`,
    `  }`,
  ]
}

function preludeSource(options: WidgetModuleOptions): string {
  return [
    `{`,
    ...(options.apiBase === undefined ? [] : [`  window.__CONCIV_API_BASE__ ??= ${JSON.stringify(options.apiBase)}`]),
    ...magicLinkConsumer(),
    `  const loginCode = consumeMagicLinkCode()`,
    `  const mount = async () => {`,
    `    if (document.querySelector(${JSON.stringify(DOCK_SCRIPT_SELECTOR)})) return`,
    `    const {mountConciv} = await import(${JSON.stringify(options.embedEntry)})`,
    `    mountConciv(document.body, {id: 'conciv', logRedact: ${JSON.stringify(options.logRedact)}, loginCode})`,
    `  }`,
    `  const start = () => void mount().catch(reportError)`,
    `  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true})`,
    `  else start()`,
    `}`,
    '',
  ].join('\n')
}

function packageRoot(directory: string): string {
  if (existsSync(join(directory, 'package.json'))) return directory
  const parent = dirname(directory)
  if (parent === directory) throw unpluginErrors.PACKAGE_FOLDER_NOT_FOUND()
  return packageRoot(parent)
}

export function widgetStarterPath(): string {
  return join(packageRoot(dirname(fileURLToPath(import.meta.url))), 'dist', 'core', 'widget-start.js')
}

export function resolveWidgetModule(id: string): string | null {
  if (id === WIDGET_START_SPECIFIER) return widgetStarterPath()
  const cut = id.search(/[?#]/)
  const bareId = cut === -1 ? id : id.slice(0, cut)
  if (bareId === WIDGET_DOCK_ROUTE) return WIDGET_DOCK_RESOLVED_ID
  if (bareId === PRELUDE_ROUTE) return PRELUDE_RESOLVED_ID
  return bareId === WIDGET_ROUTE ? WIDGET_RESOLVED_ID : null
}

export const WIDGET_RESOLVED_IDS: readonly string[] = [WIDGET_RESOLVED_ID, WIDGET_DOCK_RESOLVED_ID, PRELUDE_RESOLVED_ID]

export function isWidgetModule(id: string): boolean {
  return WIDGET_RESOLVED_IDS.includes(id)
}

export function loadWidgetModule(id: string, options: WidgetModuleOptions): string | null {
  if (id === PRELUDE_RESOLVED_ID) return preludeSource(options)
  if (id === WIDGET_DOCK_RESOLVED_ID) return widgetModuleSource('dock', options)
  return id === WIDGET_RESOLVED_ID ? widgetModuleSource('page', options) : null
}
