import {readFile} from 'node:fs/promises'
import {Effect} from 'effect'
import {DEVTOOLS, type Devtool} from './devtools-flight-machine.js'

const VIRTUAL_PREFIX = 'virtual:conciv-tanstack-devtools/'
const WRAPPER_PREFIX = `\0${VIRTUAL_PREFIX}wrapper/`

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

function isPanel(name: string): name is Panel {
  return Object.hasOwn(PANELS, name)
}

function readPanel(id: string): Panel | null {
  const name = id.startsWith(VIRTUAL_PREFIX) ? id.slice(VIRTUAL_PREFIX.length) : ''
  return isPanel(name) ? name : null
}

function readWrapper(id: string): Devtool | null {
  const name = id.startsWith(WRAPPER_PREFIX) ? id.slice(WRAPPER_PREFIX.length) : ''
  return DEVTOOLS.find((devtool) => devtool === name) ?? null
}

function writePanelModule(panel: Panel): string {
  return ["export {createElement} from 'react'", "export {createRoot} from 'react-dom/client'", PANELS[panel]].join(
    '\n',
  )
}

function readBuiltWrapper(devtool: Devtool) {
  return Effect.tryPromise(() => readFile(new URL(`../dist/devtools-wrapper/${devtool}.js`, import.meta.url), 'utf8'))
}

function resolveImport(id: string, importer: string | undefined): string | null {
  if (importer?.startsWith(`\0${VIRTUAL_PREFIX}`)) return null
  const devtool = DEVTOOLS.find((name) => WRAPPED[name] === id)
  return devtool === undefined ? null : `${WRAPPER_PREFIX}${devtool}`
}

export function devtoolsHooks() {
  return {
    resolveId: (id: string, importer: string | undefined) =>
      Effect.succeed(readPanel(id) === null ? resolveImport(id, importer) : `\0${id}`),
    load: (id: string) => {
      const wrapper = readWrapper(id)
      if (wrapper !== null) return readBuiltWrapper(wrapper)
      const panel = id.startsWith('\0') ? readPanel(id.slice(1)) : null
      return Effect.succeed(panel === null ? null : writePanelModule(panel))
    },
  }
}
