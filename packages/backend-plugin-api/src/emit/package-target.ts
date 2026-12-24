import {existsSync} from 'node:fs'
import {createRequire} from 'node:module'
import path from 'node:path'
import {z} from 'zod'
import {modulePath} from '@conciv/types/module-id'
import {parsedJson, sourceText} from './source-files.js'

const INLINE_CONDITIONS: readonly string[] = ['production', 'default', 'import', 'require', 'node']

const Exports = z.object({exports: z.unknown().optional()})

const Conditions = z.record(z.string(), z.unknown())

export function packageName(file: string): {readonly name: string; readonly inside: string} {
  const parts = file.split('/')
  const depth = file.startsWith('@') ? 2 : 1

  return {name: parts.slice(0, depth).join('/'), inside: parts.slice(depth).join('/')}
}

function packageDirectory(name: string, root: string): string | undefined {
  for (let at = root; at !== path.dirname(at); at = path.dirname(at)) {
    const found = path.join(at, 'node_modules', name)

    if (existsSync(path.join(found, 'package.json'))) return found
  }

  return undefined
}

function exportedTarget(entry: unknown): string | undefined {
  if (typeof entry === 'string') return entry

  const conditions = Conditions.safeParse(entry)

  if (!conditions.success) return undefined

  for (const condition of INLINE_CONDITIONS) {
    const picked = exportedTarget(conditions.data[condition])

    if (picked !== undefined) return picked
  }

  const offered = Object.values(conditions.data)

  return offered.length === 1 ? exportedTarget(offered[0]) : undefined
}

function installedFile(target: {readonly name: string; readonly inside: string}, root: string): string | undefined {
  const directory = packageDirectory(target.name, root)
  const manifest = directory === undefined ? undefined : sourceText(path.join(directory, 'package.json'))

  if (directory === undefined || manifest === undefined) return undefined

  const parsed = Exports.safeParse(parsedJson(manifest))
  const map = parsed.success ? Conditions.safeParse(parsed.data.exports) : undefined
  const picked = exportedTarget(map?.success === true ? map.data[`./${target.inside}`] : undefined)

  return picked === undefined ? undefined : path.resolve(directory, picked)
}

export function inlineTarget(id: string, root: string): string | undefined {
  const file = modulePath(id)

  if (path.isAbsolute(file)) return file

  const direct = packageName(file)

  try {
    return createRequire(path.join(root, 'package.json')).resolve(file)
  } catch {
    return installedFile(direct, root)
  }
}
