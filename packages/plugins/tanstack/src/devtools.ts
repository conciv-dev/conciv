import {existsSync, readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import path from 'node:path'
import {Effect} from 'effect'
import {z} from 'zod'

const DEVTOOLS = {
  router: {wrapper: '@tanstack/react-router-devtools', core: '@tanstack/router-devtools-core', needs: []},
  query: {
    wrapper: '@tanstack/react-query-devtools',
    core: '@tanstack/query-devtools',
    needs: ['@tanstack/react-query'],
  },
} as const

const Devtool = z.enum(['router', 'query'])
export type Devtool = z.infer<typeof Devtool>

const VIRTUAL_PREFIX = 'virtual:conciv-tanstack-devtools/'

const Manifest = z.object({name: z.string()})

function readPackageName(directory: string): string | undefined {
  const manifest = path.join(directory, 'package.json')
  return existsSync(manifest) ? Manifest.safeParse(JSON.parse(readFileSync(manifest, 'utf8'))).data?.name : undefined
}

function findPackageDirectory(directory: string, name: string): string | null {
  if (readPackageName(directory) === name) return directory
  const parent = path.dirname(directory)
  return parent === directory ? null : findPackageDirectory(parent, name)
}

export function resolveDevtoolsCore(directory: string, devtool: Devtool): Effect.Effect<string | null> {
  const spec = DEVTOOLS[devtool]
  return Effect.try(() => {
    const project = createRequire(path.join(directory, 'package.json'))
    spec.needs.forEach((name) => project.resolve(name))
    const wrapper = project.resolve(spec.wrapper)
    return findPackageDirectory(path.dirname(createRequire(wrapper).resolve(spec.core)), spec.core)
  }).pipe(Effect.orElseSucceed(() => null))
}

function readDevtool(id: string): Devtool | null {
  if (!id.startsWith(`\0${VIRTUAL_PREFIX}`)) return null
  return Devtool.safeParse(id.slice(VIRTUAL_PREFIX.length + 1)).data ?? null
}

function writeModule(devtool: Devtool, core: string | null): string {
  if (core === null) return 'export const core = null'
  const exported = `export * as core from ${JSON.stringify(core)}`
  return devtool === 'query' ? `${exported}\nexport {onlineManager as online} from '@tanstack/react-query'` : exported
}

export function devtoolsHooks(directory: string) {
  return {
    resolveId: (id: string) =>
      Effect.succeed(id.startsWith(VIRTUAL_PREFIX) && readDevtool(`\0${id}`) !== null ? `\0${id}` : null),
    load: (id: string) => {
      const devtool = readDevtool(id)
      if (devtool === null) return Effect.succeed(null)
      return Effect.map(resolveDevtoolsCore(directory, devtool), (core) => writeModule(devtool, core))
    },
  }
}
