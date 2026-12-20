import {isAbsolute, relative, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {log} from 'evlog'
import {readPackageJSON} from 'pkg-types'
import type {ConcivConfig} from '@conciv/types/config-types'

const RUNTIME_EXPORT = './runtime-entry'

const SCRIPT_EXTENSIONS = ['', '.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts']

const LEADING_DIRECTIVE = /^\s*(['"])use [a-z-]+\1;?[^\S\n]*\n/u

function extension(id: string): string {
  const path = id.split(/[?#]/u)[0] ?? ''
  const dot = path.lastIndexOf('.')
  return dot > path.lastIndexOf('/') ? path.slice(dot) : ''
}

export function isScriptModule(id: string): boolean {
  return SCRIPT_EXTENSIONS.includes(extension(id))
}

export function isAppModule(id: string, root: string): boolean {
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

function entryPath(entry: string, root: string): string {
  if (entry.startsWith('file://')) return fileURLToPath(entry)
  return entry.startsWith('.') || isAbsolute(entry) ? resolve(root, entry) : entry
}

async function readManifest(entry: string, root: string) {
  try {
    return await readPackageJSON(entryPath(entry, root), {url: root})
  } catch (error) {
    log.error({
      message: 'a configured plugin could not be read, so no early runtime of its is added to the page',
      action: 'unplugin',
      entry,
      error,
    })
    return undefined
  }
}

async function runtimeSpecifier(entry: string, root: string): Promise<string | undefined> {
  const {name, exports} = (await readManifest(entry, root)) ?? {}
  if (typeof name !== 'string' || typeof exports !== 'object' || exports === null) return undefined
  return RUNTIME_EXPORT in exports ? `${name}${RUNTIME_EXPORT.slice(1)}` : undefined
}

export async function preludeSpecifiers(plugins: ConcivConfig['plugins'], root: string): Promise<readonly string[]> {
  const entries = (plugins ?? []).map((plugin) => (typeof plugin === 'string' ? plugin : plugin[0]))
  const found = await Promise.all(entries.map((entry) => runtimeSpecifier(entry, root)))
  return found.filter((specifier) => specifier !== undefined)
}
