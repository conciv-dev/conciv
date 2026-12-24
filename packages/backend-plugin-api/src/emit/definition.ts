import {existsSync, readdirSync} from 'node:fs'
import {createRequire} from 'node:module'
import path from 'node:path'
import {z} from 'zod'
import {declaresBundlerHook} from '../split/analyse.js'
import {langOfFile} from '../split/lang.js'
import {isScriptName, namedFrom, parsedJson, sourceText} from './source-files.js'

export const MARKER = 'defineBundlerHook'

const WIDGET_PACKAGE = '@conciv/app'

const DEFINITION_DIR = 'src'

export interface Engine {
  readonly code: string
  readonly file: string
  readonly lifted: boolean
}

type Manifest = {
  readonly name?: string
  readonly conciv?: {readonly builtin?: boolean}
  readonly dependencies?: Record<string, string>
  readonly devDependencies?: Record<string, string>
}

const ManifestSchema = z.object({
  name: z.string().optional(),
  conciv: z.object({builtin: z.boolean().optional()}).loose().optional(),
  dependencies: z.record(z.string(), z.string()).optional(),
  devDependencies: z.record(z.string(), z.string()).optional(),
})

function readManifest(file: string): Manifest | undefined {
  const text = sourceText(file)

  if (text === undefined) return undefined

  const parsed = ManifestSchema.safeParse(parsedJson(text))

  return parsed.success ? parsed.data : undefined
}

function declaredDependencies(manifest: Manifest): readonly string[] {
  return [...Object.keys(manifest.dependencies ?? {}), ...Object.keys(manifest.devDependencies ?? {})]
}

function resolveManifestPath(name: string, from: string): string | undefined {
  try {
    return createRequire(path.join(from, 'package.json')).resolve(`${name}/package.json`)
  } catch {
    return undefined
  }
}

function builtinRoots(cwd: string): readonly string[] {
  const manifest = readManifest(path.join(cwd, 'package.json'))

  if (manifest === undefined) return []

  return declaredDependencies(manifest).flatMap((name) => {
    const file = resolveManifestPath(name, cwd)
    const found = file === undefined ? undefined : readManifest(file)

    return found?.conciv?.builtin === true && file !== undefined ? [path.dirname(file)] : []
  })
}

export function twoDefinitions(one: string, other: string): string {
  const cwd = process.cwd()

  return `${namedFrom(cwd, one)} and ${namedFrom(cwd, other)} both declare a plugin's ${MARKER}, and a plugin has one engine definition`
}

function scanDefinitions(directory: string): readonly Engine[] {
  if (!existsSync(directory)) return []

  return readdirSync(directory).flatMap((name): Engine[] => {
    const file = path.join(directory, name)
    const code = isScriptName(name) ? sourceText(file) : undefined

    if (code === undefined || !code.includes(MARKER) || !declaresBundlerHook(code, langOfFile(file))) return []

    return [{code, file, lifted: false}]
  })
}

function oneDefinition(found: readonly Engine[]): Engine | undefined {
  const [first, second] = found

  if (first !== undefined && second !== undefined) throw new Error(twoDefinitions(first.file, second.file))

  return first
}

export function isBuiltinPackage(cwd: string): boolean {
  return readManifest(path.join(cwd, 'package.json'))?.conciv?.builtin === true
}

export function carriesTheBuiltins(cwd: string): boolean {
  return readManifest(path.join(cwd, 'package.json'))?.name === WIDGET_PACKAGE
}

function carriedBuiltin(cwd: string): Engine | undefined {
  if (!carriesTheBuiltins(cwd)) return undefined

  const roots = builtinRoots(cwd)
  const found = oneDefinition(roots.flatMap((root) => scanDefinitions(path.join(root, DEFINITION_DIR))))

  if (found !== undefined) return found

  throw new Error(
    `${WIDGET_PACKAGE} carries the page halves of the built-in plugin, and no module under ${roots.map((root) => path.join(namedFrom(cwd, root), DEFINITION_DIR)).join(', ') || `the ${DEFINITION_DIR} of a dependency marked conciv.builtin`} declares a plugin's ${MARKER}`,
  )
}

export function diskDefinition(entry: string): Engine | undefined {
  return carriedBuiltin(process.cwd()) ?? oneDefinition(scanDefinitions(path.dirname(entry)))
}
