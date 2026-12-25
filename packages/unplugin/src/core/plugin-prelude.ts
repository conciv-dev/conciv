import {stat} from 'node:fs/promises'
import {isAbsolute, resolve} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {log} from 'evlog'
import {parseSync} from 'oxc-parser'
import {z} from 'zod'
import * as Host from '@conciv/backend-plugin-api/host'
import type {Enforce} from '@conciv/backend-plugin-api/effect/plugin'
import {causeFrom, unpluginErrors} from '@conciv/errors'
import type {ConcivConfig} from '@conciv/types/config-types'

type PreludeDeclaration = {
  readonly id: string
  readonly enforce?: Enforce
  readonly prelude?: () => string
}

type Entries = NonNullable<ConcivConfig['plugins']>

const DefinitionSchema = z.object({
  enforce: z.enum(['pre', 'post']).optional(),
  prelude: z.custom<() => string>((value) => typeof value === 'function').optional(),
})

const ModuleSchema = z.object({default: DefinitionSchema.optional()})

const BROWSER_SPECIFIER = /^(\.{1,2}\/|\/|[a-z][a-z\d+\-.]*:)/i

function pluginTargets(entries: Entries): readonly string[] {
  const named = entries.map((entry) => (typeof entry === 'string' ? entry : entry[0]))
  const removed = new Set(named.filter((name) => name.startsWith('-')).map((name) => name.slice(1)))
  return named.filter((name) => !name.startsWith('-') && !removed.has(name))
}

async function engineEntry(target: string, root: string): Promise<string | undefined> {
  const local = target.startsWith('file://')
    ? fileURLToPath(target)
    : target.startsWith('./') || target.startsWith('../')
      ? resolve(root, target)
      : isAbsolute(target)
        ? target
        : undefined
  if (local === undefined) return (await Host.resolve({directory: root, name: target})).server
  const entry = await stat(local).then(
    (stats) => (stats.isFile() ? pathToFileURL(local).href : undefined),
    () => undefined,
  )
  return entry ?? (await Host.resolve({directory: local})).server
}

async function declaration(target: string, root: string): Promise<PreludeDeclaration | undefined> {
  const entry = await engineEntry(target, root).catch(() => undefined)
  if (entry === undefined) {
    log.warn({
      message: "a plugin's engine entry was not found, so a prelude it declares did not reach the page",
      action: 'unplugin',
      plugin: target,
    })
    return undefined
  }
  const loaded = await Host.load(entry).catch((error: unknown) => {
    throw unpluginErrors.PRELUDE_NOT_PRODUCED({plugin: target, ...causeFrom(error)})
  })
  const parsed = ModuleSchema.safeParse(loaded)
  const definition = parsed.success ? parsed.data.default : undefined
  if (definition?.prelude === undefined) return undefined
  return {id: target, enforce: definition.enforce, prelude: definition.prelude}
}

function callProducer(plugin: string, produced: () => string): string {
  try {
    return produced()
  } catch (error) {
    throw unpluginErrors.PRELUDE_NOT_PRODUCED({plugin, ...causeFrom(error)})
  }
}

function produce(declared: PreludeDeclaration): string {
  if (declared.prelude === undefined) return ''
  const text = callProducer(declared.id, declared.prelude)
  refusePreludeText(declared.id, text)
  return text
}

function refusePreludeText(plugin: string, text: string): void {
  const parsed = parseSync(`${plugin}.prelude.js`, text, {lang: 'js'})
  const [staticImport] = parsed.module.staticImports
  if (staticImport !== undefined)
    throw unpluginErrors.PRELUDE_IMPORT_STATEMENT({plugin, specifier: staticImport.moduleRequest.value})
  const [failure] = parsed.errors
  if (failure !== undefined) throw unpluginErrors.PRELUDE_NOT_PARSEABLE({plugin, reason: failure.message})
  for (const dynamic of parsed.module.dynamicImports) {
    const specifier = text.slice(dynamic.moduleRequest.start, dynamic.moduleRequest.end)
    const literal = /^(['"])(.*)\1$/s.exec(specifier)
    if (literal === null) continue
    if (!BROWSER_SPECIFIER.test(literal[2] ?? '')) throw unpluginErrors.PRELUDE_BARE_SPECIFIER({plugin, specifier})
  }
}

function inOrder(declared: readonly PreludeDeclaration[]): readonly PreludeDeclaration[] {
  const at = (enforce: Enforce | undefined) => declared.filter((one) => one.enforce === enforce)
  return [...at('pre'), ...at(undefined), ...at('post')]
}

async function collectPreludes(input: {
  readonly builtins: readonly PreludeDeclaration[]
  readonly plugins: Entries
  readonly root: string
}): Promise<readonly string[]> {
  const configured = await Promise.all(pluginTargets(input.plugins).map((target) => declaration(target, input.root)))
  const declared = [...input.builtins, ...configured].filter((one) => one !== undefined)
  return inOrder(declared)
    .map(produce)
    .filter((text) => text.trim() !== '')
}

export async function pluginPreludes(options: ConcivConfig, root: string): Promise<readonly string[]> {
  if (options.enabled === false || options.widget === false) return []
  const {builtinPreludes} = await import('@conciv/backend/preludes')
  return collectPreludes({builtins: builtinPreludes, plugins: options.plugins ?? [], root})
}
