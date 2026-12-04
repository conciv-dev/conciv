import {readFile} from 'node:fs/promises'
import {Effect} from 'effect'
import {DEVTOOLS, type Devtool} from './devtools-flight-machine.js'

const WRAPPER_PREFIX = '\0virtual:conciv-tanstack-devtools/wrapper/'

const WRAPPED = {
  router: '@tanstack/react-router-devtools',
  query: '@tanstack/react-query-devtools',
  unified: '@tanstack/react-devtools',
} as const satisfies Record<Devtool, string>

function readWrapper(id: string): Devtool | null {
  const name = id.startsWith(WRAPPER_PREFIX) ? id.slice(WRAPPER_PREFIX.length) : ''
  return DEVTOOLS.find((devtool) => devtool === name) ?? null
}

function readBuiltWrapper(devtool: Devtool) {
  return Effect.tryPromise(() => readFile(new URL(`../dist/devtools-wrapper/${devtool}.js`, import.meta.url), 'utf8'))
}

function resolveImport(id: string, importer: string | undefined): string | null {
  if (importer?.startsWith(WRAPPER_PREFIX)) return null
  const devtool = DEVTOOLS.find((name) => WRAPPED[name] === id)
  return devtool === undefined ? null : `${WRAPPER_PREFIX}${devtool}`
}

export function devtoolsHooks() {
  return {
    resolveId: (id: string, importer: string | undefined) => Effect.succeed(resolveImport(id, importer)),
    load: (id: string) => {
      const wrapper = readWrapper(id)
      return wrapper === null ? Effect.succeed(null) : readBuiltWrapper(wrapper)
    },
  }
}
