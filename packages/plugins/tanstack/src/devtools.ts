import {Effect} from 'effect'

const VIRTUAL_PREFIX = 'virtual:conciv-tanstack-devtools/'

const PANELS = {
  router: "export {TanStackRouterDevtoolsPanelInProd} from '@tanstack/react-router-devtools'",
  query: "export {ReactQueryDevtoolsPanel} from '@tanstack/react-query-devtools/production'",
} as const

type Devtool = keyof typeof PANELS

function isDevtool(name: string): name is Devtool {
  return Object.hasOwn(PANELS, name)
}

function readDevtool(id: string): Devtool | null {
  const name = id.startsWith(VIRTUAL_PREFIX) ? id.slice(VIRTUAL_PREFIX.length) : ''
  return isDevtool(name) ? name : null
}

function writeModule(devtool: Devtool): string {
  return ["export {createElement} from 'react'", "export {createRoot} from 'react-dom/client'", PANELS[devtool]].join(
    '\n',
  )
}

export function devtoolsHooks() {
  return {
    resolveId: (id: string) => Effect.succeed(readDevtool(id) === null ? null : `\0${id}`),
    load: (id: string) => {
      const devtool = id.startsWith('\0') ? readDevtool(id.slice(1)) : null
      return Effect.succeed(devtool === null ? null : writeModule(devtool))
    },
  }
}
