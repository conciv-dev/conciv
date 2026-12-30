import {z} from 'zod'
import {join} from 'node:path'
import {importLineFor} from './rank.js'
import {Effect, type FileSystem} from 'effect'
import {parseSync, type Program} from 'oxc-parser'
import type {ModuleResolve} from '../identity/stamper.js'
import {componentName, writtenName} from './read-module.js'
import {type AvailableComponent, canonicalName, DEFAULT_EXPORT} from '../model/component.js'

const MANIFEST = 'package.json'

const MODULES = 'node_modules'

const QUERY_MARK = '?'

const VIRTUAL_MARK = '\0'

const RELATIVE_MARK = '.'

const NOTHING = 0

const READ_AT_ONCE = 8

const FILES_PER_PACKAGE = 40

const DependenciesSchema = z.object({dependencies: z.record(z.string().min(1), z.string()).optional()})

const VersionSchema = z.object({version: z.string().min(1).optional()})

type Exported = {
  readonly names: readonly string[]
  readonly stars: readonly string[]
}

const declaredNames = (
  declaration: NonNullable<Extract<Program['body'][number], {type: 'ExportNamedDeclaration'}>['declaration']>,
): readonly string[] => {
  if (declaration.type === 'FunctionDeclaration' || declaration.type === 'ClassDeclaration')
    return declaration.id === null ? [] : [declaration.id.name]
  if (declaration.type !== 'VariableDeclaration') return []
  return declaration.declarations.flatMap((declarator) =>
    declarator.id.type === 'Identifier' ? [declarator.id.name] : [],
  )
}

const specifierNames = (
  statement: Extract<Program['body'][number], {type: 'ExportNamedDeclaration'}>,
): readonly string[] => {
  if (statement.exportKind === 'type') return []
  const written = statement.specifiers.flatMap((specifier): readonly string[] => {
    if (specifier.exportKind === 'type') return []
    const name = writtenName(specifier.exported)
    return name === null ? [] : [name]
  })
  return statement.declaration === null ? written : [...written, ...declaredNames(statement.declaration)]
}

const starSpecifier = (
  statement: Extract<Program['body'][number], {type: 'ExportAllDeclaration'}>,
): readonly string[] =>
  statement.exported === null && statement.source.value.startsWith(RELATIVE_MARK) ? [statement.source.value] : []

const namedExports = (program: Program): Exported => ({
  names: program.body.flatMap((statement) =>
    statement.type === 'ExportNamedDeclaration' ? specifierNames(statement) : [],
  ),
  stars: program.body.flatMap((statement) =>
    statement.type === 'ExportAllDeclaration' ? starSpecifier(statement) : [],
  ),
})

const readLanguage = (file: string): 'ts' | 'tsx' | 'jsx' => {
  if (file.endsWith('.tsx')) return 'tsx'
  return /\.[cm]?ts$/u.test(file) ? 'ts' : 'jsx'
}

const parsedExports = (input: {readonly file: string; readonly code: string}): Exported | null => {
  const parsed = parseSync(input.file, input.code, {sourceType: 'module', lang: readLanguage(input.file)})
  const [error] = parsed.errors
  return error === undefined ? namedExports(parsed.program) : null
}

const resolvedFile = (id: string | null): string | null => {
  if (id === null || id.startsWith(VIRTUAL_MARK)) return null
  const file = id.split(QUERY_MARK)[NOTHING] ?? id
  return file === '' ? null : file
}

const exportedFrom = (input: {
  readonly fs: FileSystem.FileSystem
  readonly resolve: ModuleResolve
  readonly file: string
  readonly seen: Set<string>
}): Effect.Effect<readonly string[]> =>
  Effect.gen(function* () {
    if (input.seen.has(input.file) || input.seen.size >= FILES_PER_PACKAGE) return []
    input.seen.add(input.file)
    const code = yield* input.fs.readFileString(input.file).pipe(Effect.orElseSucceed(() => null))
    if (code === null) return []
    const read = yield* Effect.try(() => parsedExports({file: input.file, code})).pipe(Effect.orElseSucceed(() => null))
    if (read === null) return []
    const starred = yield* Effect.forEach(read.stars, (specifier) =>
      input.resolve({specifier, importer: input.file}).pipe(
        Effect.map(resolvedFile),
        Effect.flatMap((file) => (file === null ? Effect.succeed([]) : exportedFrom({...input, file}))),
      ),
    )
    return [...read.names, ...starred.flat()]
  })

const packageVersion = (input: {
  readonly fs: FileSystem.FileSystem
  readonly root: string
  readonly pkg: string
}): Effect.Effect<string | null> =>
  input.fs.readFileString(join(input.root, MODULES, input.pkg, MANIFEST)).pipe(
    Effect.flatMap((text) => Effect.try(() => VersionSchema.parse(JSON.parse(text)).version ?? null)),
    Effect.orElseSucceed(() => null),
  )

const packageExports = (input: {
  readonly fs: FileSystem.FileSystem
  readonly root: string
  readonly resolve: ModuleResolve
  readonly pkg: string
}): Effect.Effect<readonly AvailableComponent[]> =>
  Effect.gen(function* () {
    const entry = yield* input
      .resolve({specifier: input.pkg, importer: join(input.root, MANIFEST)})
      .pipe(Effect.map(resolvedFile))
    if (entry === null) return []
    const names = yield* exportedFrom({fs: input.fs, resolve: input.resolve, file: entry, seen: new Set()})
    const version = yield* packageVersion({fs: input.fs, root: input.root, pkg: input.pkg})
    const held = new Map<string, AvailableComponent>()
    for (const name of names) {
      if (name === DEFAULT_EXPORT || !componentName(name) || held.has(name)) continue
      held.set(name, {
        standing: 'available',
        name,
        exported: name,
        pkg: input.pkg,
        version,
        specifier: input.pkg,
        importLine: importLineFor({name, exported: name, specifier: input.pkg}),
      })
    }
    return [...held.values()]
  })

const dependencyNames = (input: {
  readonly fs: FileSystem.FileSystem
  readonly root: string
}): Effect.Effect<readonly string[]> =>
  input.fs.readFileString(join(input.root, MANIFEST)).pipe(
    Effect.flatMap((text) =>
      Effect.try(() => Object.keys(DependenciesSchema.parse(JSON.parse(text)).dependencies ?? {}).toSorted()),
    ),
    Effect.orElseSucceed((): readonly string[] => []),
  )

export const availableExports = (input: {
  readonly fs: FileSystem.FileSystem
  readonly root: string
  readonly resolve: ModuleResolve
}): Effect.Effect<ReadonlyMap<string, AvailableComponent>> =>
  Effect.gen(function* () {
    const named = yield* dependencyNames(input)
    const read = yield* Effect.forEach(named, (pkg) => packageExports({...input, pkg}), {concurrency: READ_AT_ONCE})
    const held = new Map<string, AvailableComponent>()
    for (const each of read.flat()) {
      const canonical = canonicalName(each.name)
      if (canonical !== '' && !held.has(canonical)) held.set(canonical, each)
    }
    return held
  })
