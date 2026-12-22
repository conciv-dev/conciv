import {relative} from 'node:path'
import {log} from 'evlog'
import type {UnpluginContextMeta, UnpluginOptions} from 'unplugin'
import type {ConcivConfig} from '@conciv/types/config-types'
import {hooksSource, pageHooksFiles, type Hooks} from './hooks-files.js'
import {isScriptModule} from './plugin-bundlers.js'
import {addPrelude} from './source-text.js'

const HOOKS_PREFIX = 'conciv-hooks/'

const VIRTUAL_PREFIX = `virtual:${HOOKS_PREFIX}`

const RESOLVED_PREFIX = `\0${VIRTUAL_PREFIX}`

const SCHEMELESS_FRAMEWORKS: readonly string[] = ['webpack', 'rspack']

export function hooksAliasId(name: string): string {
  return `${HOOKS_PREFIX}${name}`
}

export function isAppModule(id: string, root: string): boolean {
  if (id.startsWith('\0') || id.startsWith(VIRTUAL_PREFIX)) return false
  const path = id.split(/[?#]/u)[0] ?? ''
  if (!isScriptModule(path) || path.includes('node_modules')) return false
  return !relative(root, path).startsWith('..')
}

function servedSource(file: string): string {
  const source = hooksSource(file)

  if (source === '') {
    log.error({
      message: "a plugin's hooks could not be read when the page asked for them, so they do not reach it",
      action: 'unplugin',
      file,
    })
  }

  return source
}

export function concivPrelude(
  plugins: ConcivConfig['plugins'],
  root: string,
  framework: UnpluginContextMeta['framework'],
): UnpluginOptions {
  const files = pageHooksFiles(plugins, root)
  const claims = (id: string) => isAppModule(id, root)
  const named = async (id: string, prefix: string) => {
    if (!id.startsWith(prefix)) return undefined

    const name = id.slice(prefix.length)

    return (await files).find((hooks) => hooks.name === name)
  }
  const specifier = (hooks: Hooks) =>
    SCHEMELESS_FRAMEWORKS.includes(framework) ? hooks.file : `${VIRTUAL_PREFIX}${hooks.name}`
  const transform = async (code: string, id: string) => {
    if (!claims(id)) return null
    const injected = addPrelude(code, (await files).map(specifier))

    return injected === code ? null : injected
  }
  const resolveId = async (id: string) =>
    (await named(id, VIRTUAL_PREFIX)) === undefined ? null : `${RESOLVED_PREFIX}${id.slice(VIRTUAL_PREFIX.length)}`
  const load = async (id: string) => {
    const hooks = await named(id, RESOLVED_PREFIX)

    return hooks === undefined ? null : servedSource(hooks.file)
  }

  return {
    name: 'conciv:prelude',
    transformInclude: claims,
    loadInclude: (id: string) => id.startsWith(RESOLVED_PREFIX),
    transform,
    resolveId,
    load,
    vite: {apply: 'serve', enforce: 'pre', transform, resolveId, load},
  }
}
