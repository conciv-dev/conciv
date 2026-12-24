import {readFileSync} from 'node:fs'
import path from 'node:path'

const SCRIPT_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']

export function sourceText(file: string): string | undefined {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
}

export function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

export function isScriptName(name: string): boolean {
  return SCRIPT_EXTENSIONS.includes(path.extname(name))
}

export function namedFrom(root: string, file: string): string {
  const relative = path.relative(root, file)

  return relative.startsWith('..') ? file : relative
}
