import {relative} from 'node:path'
import {log} from 'evlog'
import type {UnpluginContextMeta, UnpluginOptions} from 'unplugin'
import {modulePath} from '@conciv/types/module-id'
import type {ConcivConfig} from '@conciv/types/config-types'
import {hooksSource, pageHooksFiles, type Hooks} from './hooks-files.js'
import {isScriptModule} from './plugin-bundlers.js'
import {addPrelude} from './source-text.js'

const HOOKS_PREFIX = 'conciv-hooks/'

const HOOKS_QUERY = 'conciv-hooks'

const HOOKS_SUFFIX = `?${HOOKS_QUERY}`

const RESOLVING_FRAMEWORKS: readonly string[] = ['webpack', 'rspack']

export function hooksAliasId(name: string): string {
  return `${HOOKS_PREFIX}${name}`
}

function hooksModuleId(file: string): string {
  return `${file}${HOOKS_SUFFIX}`
}

function asksForHooks(id: string): boolean {
  return id.endsWith(HOOKS_SUFFIX)
}

export function isAppModule(id: string, root: string): boolean {
  if (id.startsWith('\0') || asksForHooks(id)) return false
  const file = modulePath(id)
  if (!isScriptModule(file) || file.includes('node_modules')) return false
  return !relative(root, file).startsWith('..')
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
  context: {readonly root: string; readonly framework: UnpluginContextMeta['framework']},
): UnpluginOptions {
  const {root, framework} = context
  const asked: {files: Promise<readonly Hooks[]> | undefined} = {files: undefined}
  const files = () => (asked.files ??= pageHooksFiles(plugins, root))
  const claims = (id: string) => isAppModule(id, root)
  const specifier = (hooks: Hooks) =>
    RESOLVING_FRAMEWORKS.includes(framework) ? hooks.file : hooksModuleId(hooks.file)
  const askedFor = async (id: string): Promise<Hooks | undefined> =>
    asksForHooks(id) ? (await files()).find((hooks) => hooksModuleId(hooks.file) === id) : undefined
  const transform = async (code: string, id: string) => {
    if (!claims(id)) return null

    const injected = addPrelude(code, (await files()).map(specifier))

    return injected === code ? null : injected
  }
  const resolveId = async (id: string) => ((await askedFor(id)) === undefined ? null : id)
  const load = async (id: string) => {
    const hooks = await askedFor(id)

    return hooks === undefined ? null : servedSource(hooks.file)
  }

  return {
    name: 'conciv:prelude',
    transformInclude: claims,
    loadInclude: asksForHooks,
    transform,
    resolveId,
    load,
    vite: {apply: 'serve', enforce: 'pre', transform, resolveId, load},
  }
}
