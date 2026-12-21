import {existsSync} from 'node:fs'
import {copyFile, mkdir, writeFile} from 'node:fs/promises'
import {basename, dirname, isAbsolute, join, relative, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {log} from 'evlog'
import {resolvePackageJSON} from 'pkg-types'
import type {UnpluginOptions} from 'unplugin'
import type {ConcivConfig} from '@conciv/types/config-types'
import {isScriptModule} from './plugin-bundlers.js'

const EARLY_NAME = 'runtime-entry.js'

const EARLY_DIR = 'dist'

const EARLY_PACKAGE = 'conciv-early'

const LEADING_DIRECTIVE = /^\s*(['"])use [a-z-]+\1;?[^\S\n]*\n/u

const EARLY_MANIFEST = `${JSON.stringify(
  {name: EARLY_PACKAGE, private: true, type: 'module', sideEffects: true, exports: {'./*': './*.js'}},
  null,
  2,
)}\n`

export {EARLY_PACKAGE}

function isAppModule(id: string, root: string): boolean {
  if (id.startsWith('\0')) return false
  const path = id.split(/[?#]/u)[0] ?? ''
  if (!isScriptModule(path) || path.includes('node_modules')) return false
  return !relative(root, path).startsWith('..')
}

export function withRuntimeImport(code: string, specifier: string): string {
  const line = `import ${JSON.stringify(specifier)}\n`
  if (code.startsWith(line)) return code
  const directive = LEADING_DIRECTIVE.exec(code)?.[0]
  if (directive === undefined) return `${line}${code}`
  const body = code.slice(directive.length)
  return body.startsWith(line) ? code : `${directive}${line}${body}`
}

type Early = {readonly file: string; readonly name: string}

function isPathEntry(entry: string): boolean {
  return entry.startsWith('.') || entry.startsWith('file://') || isAbsolute(entry)
}

function entryPath(entry: string, root: string): string {
  if (entry.startsWith('file://')) return fileURLToPath(entry)
  return entry.startsWith('.') || isAbsolute(entry) ? resolve(root, entry) : entry
}

function earlyIn(directory: string): Early | undefined {
  const file = join(directory, EARLY_DIR, EARLY_NAME)

  return existsSync(file) ? {file, name: basename(directory)} : undefined
}

async function pluginDirectory(entry: string, root: string): Promise<string | undefined> {
  const path = entryPath(entry, root)

  if (isPathEntry(entry)) return path

  try {
    return dirname(await resolvePackageJSON(path, {url: root}))
  } catch (error) {
    log.error({
      message: 'a configured plugin could not be read, so no early half of its reaches the page',
      action: 'unplugin',
      entry,
      error,
    })

    return undefined
  }
}

async function pluginEarly(entry: string, root: string): Promise<Early | undefined> {
  const directory = await pluginDirectory(entry, root)

  return directory === undefined ? undefined : earlyIn(directory)
}

function builtinEarly(): Early | undefined {
  try {
    const mount = fileURLToPath(import.meta.resolve('@conciv/app'))

    return earlyIn(dirname(dirname(mount)))
  } catch (error) {
    log.error({
      message: 'the app the widget mounts could not be read, so no early half of a built-in reaches the page',
      action: 'unplugin',
      error,
    })

    return undefined
  }
}

async function staged({file, name}: Early, root: string): Promise<string | undefined> {
  const directory = join(root, 'node_modules', EARLY_PACKAGE)

  try {
    await mkdir(directory, {recursive: true})
    await writeFile(join(directory, 'package.json'), EARLY_MANIFEST)
    await copyFile(file, join(directory, `${name}.js`))

    return `${EARLY_PACKAGE}/${name}`
  } catch (error) {
    log.error({
      message: 'a plugin early half could not be staged for the app, so it does not reach the page',
      action: 'unplugin',
      file,
      error,
    })

    return undefined
  }
}

export async function preludeSpecifiers(plugins: ConcivConfig['plugins'], root: string): Promise<readonly string[]> {
  const entries = (plugins ?? []).map((plugin) => (typeof plugin === 'string' ? plugin : plugin[0]))
  const early = [builtinEarly(), ...(await Promise.all(entries.map((entry) => pluginEarly(entry, root))))]
  const specifiers = await Promise.all(early.map((found) => (found === undefined ? undefined : staged(found, root))))

  return specifiers.filter((specifier) => specifier !== undefined)
}

export function concivPrelude(plugins: ConcivConfig['plugins'], root: string): UnpluginOptions {
  const specifiers = preludeSpecifiers(plugins, root)
  const claims = (id: string) => isAppModule(id, root)
  const transform = async (code: string, id: string) => {
    if (!claims(id)) return null
    const injected = (await specifiers).reduce(withRuntimeImport, code)

    return injected === code ? null : injected
  }

  return {
    name: 'conciv:prelude',
    transformInclude: claims,
    transform,
    vite: {apply: 'serve', enforce: 'pre', transform},
  }
}
