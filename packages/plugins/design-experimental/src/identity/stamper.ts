import {Effect, FileSystem, Layer} from 'effect'
import {parseSync} from 'oxc-parser'
import type {JSXOpeningElement, Program} from 'oxc-parser'
import {isAbsolute, join, relative, sep} from 'node:path'
import {z} from 'zod'
import {designErrors, type DesignError} from '../errors/errors.js'
import type {KeyedFile, KeyedOpening, Opening} from '../model/opening.js'
import {readModuleComponents} from '../components/read-module.js'
import {ProjectComponents} from '../services/components.js'
import {MappingStore} from '../services/mapping-store.js'
import {Stamper, type SourceMap} from '../services/stamper.js'
import {carryKeys} from './key-machine.js'
import {
  declaredKey,
  declaredList,
  digest,
  insertAt,
  lineMappings,
  moduleFile,
  packageName,
  parseOpenings,
  readImports,
  readOpenings,
  stampable,
  stampedCode,
  type Imports,
  type Stamp,
} from './stamp-machine.js'

const MAP_VERSION = 3

const NOTHING = 0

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

const ManifestSchema = z.object({version: z.string().min(1).optional()})

const learnVersions = (input: {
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
  readonly nodes: readonly JSXOpeningElement[]
  readonly openings: readonly Opening[]
  readonly keys: Readonly<Record<number, string>>
  readonly file: string
  readonly code: string
}): readonly Stamp[] =>
  input.nodes.flatMap((node, index): readonly Stamp[] => {
    const opening = input.openings[index]
    const key = input.keys[index]
    if (opening === undefined || key === undefined) return []
    if (!stampable(node)) return []
    return [
      {
        at: insertAt(node),
        key: declaredKey(node) === null ? key : null,
        site: `${input.file}:${String(opening.line)}:${String(opening.column)}`,
        list: declaredList(node, input.code),
      },
    ]
  })

const stamper = Effect.gen(function* () {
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
        const openings = readOpenings({
          code: read.text,
          nodes: read.nodes,
          imports: read.imports,
          version: (pkg) => versions.get(pkg) ?? null,
        })
        yield* components.record(
          readModuleComponents({file: named, program: read.program, nodes: read.nodes, openings}),
        )
        const before = yield* store.openings(named)
        const carried = carryKeys(
          {hash: digest(openings.map((opening) => opening.text)), file: named, before, after: openings},
          null,
        )
        yield* store.keep({file: named, keyed: keyedFile({file: named, openings, keys: carried.keys})})
        const stamps = planStamps({nodes, openings, keys: carried.keys, file: named, code: input.code})
        if (stamps.length === NOTHING) return null
        const map: SourceMap = {version: MAP_VERSION, mappings: lineMappings(input.code), names: [], sources: [file]}
        return {code: stampedCode(input.code, stamps), map}
      }).pipe(Effect.provideService(FileSystem.FileSystem, fs)),
  } satisfies Stamper
})

export const stamperLayer: Layer.Layer<Stamper, never, MappingStore | ProjectComponents | FileSystem.FileSystem> =
  Layer.effect(Stamper)(stamper)
