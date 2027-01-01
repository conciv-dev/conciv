import {z} from 'zod'
import {parseSync} from 'oxc-parser'
import {carryKeys} from './key-machine.js'
import {Effect, FileSystem, Layer} from 'effect'
import {settledMappings} from './settled-plan.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import {isAbsolute, join, relative, sep} from 'node:path'
import {MappingStore} from '../services/mapping-store.js'
import type {JSXOpeningElement, Program} from 'oxc-parser'
import {ProjectComponents} from '../services/components.js'
import {type SourceMap, Stamper} from '../services/stamper.js'
import {fomsByOpening, type PlannedOpening} from './fom-sites.js'
import {type DesignError, designErrors} from '../errors/errors.js'
import type {KeyedFile, KeyedOpening, Opening} from '../model/opening.js'
import {readModuleComponents, type ResolvedFiles} from '../components/read-module.js'
import {
  declinedKeys,
  declinedLists,
  type Imports,
  insertAt,
  lineMappings,
  listReading,
  moduleFile,
  packageName,
  parseOpenings,
  readImports,
  readOpenings,
  rowReads,
  type Stamp,
  stampable,
  stampedCode,
  stampFom,
  stampKey,
  unaddressedFoms,
  writtenFoms,
} from './stamp-machine.js'

const MAP_VERSION = 3

const NOTHING = 0

const EXAMPLES = 3

const parseModule = (file: string, code: string): Effect.Effect<Program, DesignError> =>
  Effect.try({
    try: () => parseSync(file, code, {sourceType: 'module', lang: file.endsWith('.tsx') ? 'tsx' : 'jsx'}),
    catch: (cause) => designErrors.UNPARSED({file, detail: String(cause)}),
  }).pipe(
    Effect.flatMap((parsed) => {
      const [error] = parsed.errors
      return error === undefined
        ? Effect.succeed(parsed.program)
        : Effect.fail(designErrors.UNPARSED({file, detail: error.message}))
    }),
  )

type Read = {
  readonly text: string
  readonly program: Program
  readonly nodes: readonly JSXOpeningElement[]
  readonly imports: Imports
}

const readModule = (text: string, program: Program): Read => ({
  text,
  program,
  nodes: parseOpenings(program),
  imports: readImports(program),
})

const readAuthored = (file: string, expected: number) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const text = yield* fs.readFileString(file).pipe(Effect.orElseSucceed(() => null))
    if (text === null) return null
    const program = yield* parseModule(file, text).pipe(Effect.orElseSucceed(() => null))
    if (program === null) return null
    const read = readModule(text, program)
    return read.nodes.length === expected ? read : null
  })

const MANIFEST = 'package.json'

const MODULES = 'node_modules'

const QUERY_MARK = '?'

export type ModuleResolve = (input: {
  readonly specifier: string
  readonly importer: string
}) => Effect.Effect<string | null>

const ManifestSchema = z.object({version: z.string().min(1).optional()})

export const learnVersions = (input: {
  readonly root: string
  readonly imports: Imports
  readonly known: Map<string, string | null>
}) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const names = [
      ...new Set(
        Object.values(input.imports).flatMap((specifier) => {
          const name = packageName(specifier)
          return name === null || input.known.has(name) ? [] : [name]
        }),
      ),
    ]
    yield* Effect.forEach(names, (name) =>
      fs.readFileString(join(input.root, MODULES, name, MANIFEST)).pipe(
        Effect.flatMap((text) => Effect.try(() => ManifestSchema.parse(JSON.parse(text)).version ?? null)),
        Effect.orElseSucceed(() => null),
        Effect.map((version) => void input.known.set(name, version)),
      ),
    )
  })

const projectFile = (input: {readonly root: string; readonly id: string}): string | null => {
  const file = input.id.split(QUERY_MARK)[0] ?? input.id
  const path = relative(input.root, file)
  if (path === '' || isAbsolute(path) || path.startsWith('..')) return null
  return path.split(sep).includes(MODULES) ? null : path.split(sep).join('/')
}

export const learnFiles = (input: {
  readonly resolve: ModuleResolve
  readonly imports: Imports
  readonly importer: string
  readonly root: string
}): Effect.Effect<ResolvedFiles> =>
  Effect.forEach(
    [...new Set(Object.values(input.imports).filter((specifier) => packageName(specifier) === null))],
    (specifier) =>
      input
        .resolve({specifier, importer: input.importer})
        .pipe(Effect.map((id) => [specifier, id === null ? null : projectFile({root: input.root, id})] as const)),
  ).pipe(Effect.map((read) => new Map(read)))

const insideRoot = (root: string, file: string): boolean => {
  const path = relative(root, file)
  return path !== '' && path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path)
}

const keyedFile = (input: {
  readonly file: string
  readonly openings: readonly Opening[]
  readonly keys: Readonly<Record<number, string>>
}): KeyedFile => ({
  file: input.file,
  openings: Object.fromEntries(
    input.openings.flatMap((opening, index): readonly (readonly [number, KeyedOpening])[] => {
      const key = input.keys[index]
      return key === undefined
        ? []
        : [[index, {key, tag: opening.tag, text: opening.text, props: opening.props, source: opening.source}]]
    }),
  ),
})

const planStamps = (input: {
  readonly program: Program
  readonly nodes: readonly JSXOpeningElement[]
  readonly openings: readonly Opening[]
  readonly keys: Readonly<Record<number, string>>
  readonly file: string
  readonly code: string
  readonly foms: ReadonlyMap<string, PlannedOpening>
}): readonly Stamp[] => {
  const rows = rowReads({program: input.program, nodes: input.nodes, code: input.code})
  return input.nodes.flatMap((node, index): readonly Stamp[] => {
    const opening = input.openings[index]
    const key = input.keys[index]
    if (opening === undefined || key === undefined) return []
    if (!stampable(node)) return []
    const site = `${input.file}:${String(opening.line)}:${String(opening.column)}`
    const list = listReading(node, input.code)
    return [
      {
        at: insertAt(node),
        key: stampKey(node, key),
        site,
        list,
        fom: stampFom({node, row: rows[index] ?? null, planned: input.foms.get(key) ?? null}),
      },
    ]
  })
}

const stamper = (bundler: {readonly resolve: ModuleResolve}) =>
  Effect.gen(function* () {
    const store = yield* MappingStore
    const components = yield* ProjectComponents
    const fs = yield* FileSystem.FileSystem
    const versions = new Map<string, string | null>()
    return {
      transform: (input) =>
        Effect.gen(function* () {
          const file = moduleFile(input.file)
          if (file === null) return null
          const program = yield* parseModule(file, input.code).pipe(Effect.orElseSucceed(() => null))
          if (program === null) return null
          const given = readModule(input.code, program)
          const {nodes} = given
          if (nodes.length === NOTHING) return null
          const named = insideRoot(input.root, file) ? relative(input.root, file) : file
          const read = (yield* readAuthored(file, nodes.length)) ?? given
          yield* learnVersions({root: input.root, imports: read.imports, known: versions})
          const files = yield* learnFiles({
            resolve: bundler.resolve,
            imports: read.imports,
            importer: file,
            root: input.root,
          })
          const openings = readOpenings({
            code: read.text,
            nodes: read.nodes,
            imports: read.imports,
            version: (pkg) => versions.get(pkg) ?? null,
          })
          yield* components.record(
            readModuleComponents({file: named, program: read.program, nodes: read.nodes, openings, files}),
          )
          const before = yield* store.openings(named)
          const carried = carryKeys({file: named, before, after: openings})
          yield* store.keep({file: named, keyed: keyedFile({file: named, openings, keys: carried.keys})})
          if (carried.reminted.length > NOTHING)
            yield* Log.warn('design minted a stamp key for an opening whose declared key another opening had taken', {
              file: named,
              reminted: carried.reminted.length,
              examples: carried.reminted.slice(0, EXAMPLES),
            })
          const foms = fomsByOpening(yield* settledMappings(store))
          const stamps = planStamps({
            program,
            nodes,
            openings,
            keys: carried.keys,
            file: named,
            code: input.code,
            foms,
          })
          if (stamps.length === NOTHING) return null
          const kept = declinedKeys(stamps)
          if (kept.length > NOTHING)
            yield* Log.warn(
              'design left an opening key attribute alone because its value is an expression it cannot read',
              {
                file: named,
                declined: kept.length,
                examples: kept.slice(0, EXAMPLES),
              },
            )
          const declined = declinedLists(stamps)
          if (declined.length > NOTHING)
            yield* Log.warn(
              'design left the list attribute off openings whose key it cannot read without rerunning it',
              {
                file: named,
                declined: declined.length,
                examples: declined.slice(0, EXAMPLES),
              },
            )
          const wrote = writtenFoms(stamps)
          if (wrote.length > NOTHING)
            yield* Log.info('design wrote the design node a settled pairing names onto the openings that render it', {
              file: named,
              wrote: wrote.length,
              examples: wrote
                .slice(0, EXAMPLES)
                .map((one) => `${one.site} renders ${one.node ?? `${String(one.rows)} rows of its own`}`),
            })
          const unaddressed = unaddressedFoms(stamps)
          if (unaddressed.length > NOTHING)
            yield* Log.warn(
              'design planned a design node for each row of an opening no expression in its own scope tells the rows of apart, so those rows carry none',
              {
                file: named,
                unaddressed: unaddressed.length,
                examples: unaddressed
                  .slice(0, EXAMPLES)
                  .map((one) => `${one.site} renders ${String(one.rows)} rows it cannot name`),
              },
            )
          const map: SourceMap = {version: MAP_VERSION, mappings: lineMappings(input.code), names: [], sources: [file]}
          return {code: stampedCode(input.code, stamps), map}
        }).pipe(Effect.provideService(FileSystem.FileSystem, fs)),
    } satisfies Stamper
  })

export const stamperLayer = (given: {
  readonly resolve: ModuleResolve
}): Layer.Layer<Stamper, never, MappingStore | ProjectComponents | FileSystem.FileSystem> =>
  Layer.effect(Stamper)(stamper(given))
