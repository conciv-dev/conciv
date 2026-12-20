import {Effect, FileSystem, Layer} from 'effect'
import {parseSync} from 'oxc-parser'
import type {JSXOpeningElement} from 'oxc-parser'
import {isAbsolute, relative, sep} from 'node:path'
import {designErrors, type DesignError} from '../errors/errors.js'
import type {KeyedFile, KeyedOpening, Opening} from '../model/opening.js'
import {MappingStore} from '../services/mapping-store.js'
import {Stamper, type SourceMap} from '../services/stamper.js'
import {carryKeys} from './key-machine.js'
import {
  declaredKey,
  declaredList,
  declaresSite,
  digest,
  hostElement,
  insertAt,
  lineMappings,
  moduleFile,
  parseOpenings,
  readOpenings,
  stampedCode,
  type Stamp,
} from './stamp-machine.js'

const MAP_VERSION = 3

const NOTHING = 0

const parseModule = (file: string, code: string): Effect.Effect<readonly JSXOpeningElement[], DesignError> =>
  Effect.try({
    try: () => parseSync(file, code, {sourceType: 'module', lang: file.endsWith('.tsx') ? 'tsx' : 'jsx'}),
    catch: (cause) => designErrors.UNPARSED({file, detail: String(cause)}),
  }).pipe(
    Effect.flatMap((parsed) => {
      const [error] = parsed.errors
      return error === undefined
        ? Effect.succeed(parseOpenings(parsed.program))
        : Effect.fail(designErrors.UNPARSED({file, detail: error.message}))
    }),
  )

type Authored = {readonly text: string; readonly nodes: readonly JSXOpeningElement[]}

const readAuthored = (file: string, expected: number) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const text = yield* fs.readFileString(file).pipe(Effect.orElseSucceed(() => null))
    if (text === null) return null
    const nodes = yield* parseModule(file, text).pipe(Effect.orElseSucceed(() => null))
    return nodes === null || nodes.length !== expected ? null : ({text, nodes} satisfies Authored)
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
      return key === undefined ? [] : [[index, {key, tag: opening.tag, text: opening.text, props: opening.props}]]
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
    if (!hostElement(node.name) || declaresSite(node)) return []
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
  const fs = yield* FileSystem.FileSystem
  return {
    transform: (input) =>
      Effect.gen(function* () {
        const file = moduleFile(input.file)
        if (file === null) return null
        const nodes = yield* parseModule(file, input.code).pipe(Effect.orElseSucceed(() => null))
        if (nodes === null || nodes.length === NOTHING) return null
        const named = insideRoot(input.root, file) ? relative(input.root, file) : file
        const authored = yield* readAuthored(file, nodes.length)
        const openings = readOpenings(authored?.text ?? input.code, authored?.nodes ?? nodes)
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

export const stamperLayer: Layer.Layer<Stamper, never, MappingStore | FileSystem.FileSystem> =
  Layer.effect(Stamper)(stamper)
