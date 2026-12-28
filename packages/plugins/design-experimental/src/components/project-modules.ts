import {Effect, FileSystem} from 'effect'
import {join, relative, sep} from 'node:path'
import {parseSync} from 'oxc-parser'
import {learnFiles, learnVersions, type ModuleResolve} from '../identity/stamper.js'
import {parseOpenings, readImports, readOpenings} from '../identity/stamp-machine.js'
import {readModuleComponents, type ModuleComponents} from './read-module.js'

const JSX_EXTENSIONS: readonly string[] = ['.jsx', '.tsx']

const HIDDEN_MARK = '.'

const SKIPPED: readonly string[] = ['node_modules', 'dist', 'build', 'coverage', 'public']

const READ_AT_ONCE = 8

const FILES_READ = 2000

const DIRECTORIES_DEEP = 12

const NOTHING = 0

const ONE = 1

const PATH_MARK = '/'

const jsxFile = (name: string): boolean => JSX_EXTENSIONS.some((extension) => name.endsWith(extension))

const walkable = (name: string): boolean => !name.startsWith(HIDDEN_MARK) && !SKIPPED.includes(name)

const filesUnder = (input: {
  readonly fs: FileSystem.FileSystem
  readonly root: string
}): Effect.Effect<readonly string[]> =>
  Effect.gen(function* () {
    const found: string[] = []
    const queue = [{directory: input.root, depth: NOTHING}]
    for (const item of queue) {
      if (found.length >= FILES_READ) break
      const entries = yield* input.fs.readDirectoryEntries(item.directory).pipe(Effect.orElseSucceed(() => []))
      for (const entry of entries) {
        const path = join(item.directory, entry.name)
        if (entry.type === 'File' && jsxFile(entry.name)) found.push(path)
        if (entry.type === 'Directory' && walkable(entry.name) && item.depth < DIRECTORIES_DEEP)
          queue.push({directory: path, depth: item.depth + ONE})
      }
    }
    return found.slice(NOTHING, FILES_READ)
  })

const readFile = (input: {
  readonly fs: FileSystem.FileSystem
  readonly resolve: ModuleResolve
  readonly root: string
  readonly file: string
  readonly versions: Map<string, string | null>
}): Effect.Effect<ModuleComponents | null> =>
  Effect.gen(function* () {
    const code = yield* input.fs.readFileString(input.file).pipe(Effect.orElseSucceed(() => null))
    if (code === null) return null
    const parsed = yield* Effect.try(() =>
      parseSync(input.file, code, {sourceType: 'module', lang: input.file.endsWith('.tsx') ? 'tsx' : 'jsx'}),
    ).pipe(Effect.orElseSucceed(() => null))
    const [failure] = parsed?.errors ?? []
    if (parsed === null || failure !== undefined) return null
    const {program} = parsed
    const nodes = parseOpenings(program)
    const imports = readImports(program)
    yield* learnVersions({root: input.root, imports, known: input.versions})
    const files = yield* learnFiles({resolve: input.resolve, imports, importer: input.file, root: input.root})
    const openings = readOpenings({code, nodes, imports, version: (pkg) => input.versions.get(pkg) ?? null})
    return readModuleComponents({
      file: relative(input.root, input.file).split(sep).join(PATH_MARK),
      program,
      nodes,
      openings,
      files,
    })
  }).pipe(Effect.provideService(FileSystem.FileSystem, input.fs))

export const projectModules = (input: {
  readonly fs: FileSystem.FileSystem
  readonly root: string
  readonly resolve: ModuleResolve
}): Effect.Effect<readonly ModuleComponents[]> =>
  Effect.gen(function* () {
    const files = yield* filesUnder({fs: input.fs, root: input.root})
    const versions = new Map<string, string | null>()
    const read = yield* Effect.forEach(files, (file) => readFile({...input, file, versions}), {
      concurrency: READ_AT_ONCE,
    })
    return read.flatMap((one) => (one === null ? [] : [one]))
  }).pipe(Effect.withSpan('design.project-modules'))
