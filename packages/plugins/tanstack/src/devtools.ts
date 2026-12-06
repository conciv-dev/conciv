import {access, readFile} from 'node:fs/promises'
import {dirname, isAbsolute, join, relative, sep} from 'node:path'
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

function hasManifest(directory: string) {
  return Effect.promise(() =>
    access(join(directory, 'package.json')).then(
      () => true,
      () => false,
    ),
  )
}

function importsFromOtherPackage(importer: string, root: string): Effect.Effect<boolean> {
  const file = importer.split('?')[0] ?? importer
  if (!isAbsolute(file)) return Effect.succeed(false)
  const path = relative(root, dirname(file))
  if (path.startsWith('..') || isAbsolute(path)) return Effect.succeed(true)
  const parts = path === '' ? [] : path.split(sep)
  return Effect.forEach(parts, (_part, index) => hasManifest(join(root, ...parts.slice(0, index + 1)))).pipe(
    Effect.map((found) => found.includes(true)),
  )
}

function resolveImport(id: string, importer: string | undefined, root: string): Effect.Effect<string | null> {
  const devtool = DEVTOOLS.find((name) => WRAPPED[name] === id)
  if (devtool === undefined || importer?.startsWith(WRAPPER_PREFIX)) return Effect.succeed(null)
  const wrapper = `${WRAPPER_PREFIX}${devtool}`
  if (importer === undefined) return Effect.succeed(wrapper)
  return importsFromOtherPackage(importer, root).pipe(Effect.map((other) => (other ? null : wrapper)))
}

export function devtoolsHooks(root: string) {
  return {
    resolveId: (id: string, importer: string | undefined) => resolveImport(id, importer, root),
    load: (id: string) => {
      const wrapper = readWrapper(id)
      return wrapper === null ? Effect.succeed(null) : readBuiltWrapper(wrapper)
    },
  }
}
