import {fileURLToPath} from 'node:url'
import {Effect} from 'effect'
import {DEVTOOLS, type Devtool} from './devtools-flight-machine.js'

const VIRTUAL_PREFIX = 'virtual:conciv-tanstack-devtools/'

const BUILT_WRAPPERS = fileURLToPath(new URL('../dist/devtools-wrapper/', import.meta.url))

const PANELS = {
  router: "export {TanStackRouterDevtoolsPanel} from '@tanstack/react-router-devtools'",
  query: "export {ReactQueryDevtoolsPanel} from '@tanstack/react-query-devtools'",
} as const

const WRAPPED = {
  router: '@tanstack/react-router-devtools',
  query: '@tanstack/react-query-devtools',
  unified: '@tanstack/react-devtools',
} as const satisfies Record<Devtool, string>

type Panel = keyof typeof PANELS

export type HostResolve = (spec: string) => Effect.Effect<{readonly id: string | null}, unknown>

function isPanel(name: string): name is Panel {
  return Object.hasOwn(PANELS, name)
}

function readPanel(id: string): Panel | null {
  const name = id.startsWith(VIRTUAL_PREFIX) ? id.slice(VIRTUAL_PREFIX.length) : ''
  return isPanel(name) ? name : null
}

function writePanelModule(panel: Panel): string {
  return ["export {createElement} from 'react'", "export {createRoot} from 'react-dom/client'", PANELS[panel]].join(
    '\n',
  )
}

function isBare(id: string): boolean {
  return !id.startsWith('.') && !id.startsWith('/') && !id.startsWith('\0')
}

function resolveImport(resolve: HostResolve, id: string, importer: string | undefined) {
  if (importer === undefined || importer.startsWith(`\0${VIRTUAL_PREFIX}`)) return Effect.succeed(null)
  if (importer.startsWith(BUILT_WRAPPERS))
    return isBare(id) ? resolve(id).pipe(Effect.map((resolved) => resolved.id)) : Effect.succeed(null)
  const devtool = DEVTOOLS.find((name) => WRAPPED[name] === id)
  return Effect.succeed(devtool === undefined ? null : `${BUILT_WRAPPERS}${devtool}.js`)
}

export function devtoolsHooks(resolve: HostResolve) {
  return {
    resolveId: (id: string, importer: string | undefined) =>
      readPanel(id) === null ? resolveImport(resolve, id, importer) : Effect.succeed(`\0${id}`),
    load: (id: string) => {
      const panel = id.startsWith('\0') ? readPanel(id.slice(1)) : null
      return Effect.succeed(panel === null ? null : writePanelModule(panel))
    },
  }
}
