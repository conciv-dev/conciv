import {Effect, FileSystem, Layer, Path, PlatformError} from 'effect'

type Entries = {readonly files: Map<string, Uint8Array>; readonly directories: Set<string>}

type Refusal = {readonly tag: 'NotFound' | 'AlreadyExists'; readonly method: string; readonly path: string}

function refused({tag, method, path}: Refusal) {
  return Effect.fail(PlatformError.systemError({_tag: tag, module: 'FileSystem', method, pathOrDescriptor: path}))
}

function within(parent: string, child: string): boolean {
  return child === parent || child.startsWith(parent === '/' ? '/' : `${parent}/`)
}

function moved({from, to}: {readonly from: string; readonly to: string}, path: string): string {
  return path === from ? to : `${to}${path.slice(from.length)}`
}

function makeMemoryFileSystem(path: Path.Path, entries: Entries): FileSystem.FileSystem {
  const absolute = (input: string) => path.resolve('/', input)
  const exists = (input: string) => entries.files.has(input) || entries.directories.has(input)
  const ancestors = (input: string): string[] => (input === '/' ? ['/'] : [...ancestors(path.dirname(input)), input])
  const readFile = (input: string): Effect.Effect<Uint8Array, PlatformError.PlatformError> => {
    const file = entries.files.get(absolute(input))
    return file === undefined ? refused({tag: 'NotFound', method: 'readFile', path: input}) : Effect.succeed(file)
  }
  const writeFile: FileSystem.FileSystem['writeFile'] = (input, data, options) => {
    const target = absolute(input)
    if (options?.flag === 'wx' && exists(target))
      return refused({tag: 'AlreadyExists', method: 'writeFile', path: input})
    if (!entries.directories.has(path.dirname(target)))
      return refused({tag: 'NotFound', method: 'writeFile', path: input})
    return Effect.sync(() => {
      entries.files.set(target, data)
    })
  }
  return FileSystem.makeNoop({
    exists: (input) => Effect.succeed(exists(absolute(input))),
    makeDirectory: (input, options) => {
      const target = absolute(input)
      if (options?.recursive === true)
        return Effect.sync(() => ancestors(target).forEach((dir) => entries.directories.add(dir)))
      if (exists(target)) return refused({tag: 'AlreadyExists', method: 'makeDirectory', path: input})
      if (!entries.directories.has(path.dirname(target)))
        return refused({tag: 'NotFound', method: 'makeDirectory', path: input})
      return Effect.sync(() => {
        entries.directories.add(target)
      })
    },
    writeFile,
    writeFileString: (input, data, options) => writeFile(input, new TextEncoder().encode(data), options),
    readFile,
    readFileString: (input) => readFile(input).pipe(Effect.map((bytes) => new TextDecoder().decode(bytes))),
    realPath: (input) => {
      const target = absolute(input)
      return exists(target) ? Effect.succeed(target) : refused({tag: 'NotFound', method: 'realPath', path: input})
    },
    rename: (from, to) => {
      const source = absolute(from)
      const target = absolute(to)
      if (!exists(source)) return refused({tag: 'NotFound', method: 'rename', path: from})
      return Effect.sync(() => {
        ;[...entries.files].forEach(([file, data]) => {
          if (!within(source, file)) return
          entries.files.delete(file)
          entries.files.set(moved({from: source, to: target}, file), data)
        })
        ;[...entries.directories].forEach((dir) => {
          if (!within(source, dir)) return
          entries.directories.delete(dir)
          entries.directories.add(moved({from: source, to: target}, dir))
        })
      })
    },
    remove: (input, options) => {
      const target = absolute(input)
      if (!exists(target))
        return options?.force === true ? Effect.void : refused({tag: 'NotFound', method: 'remove', path: input})
      return Effect.sync(() => {
        ;[...entries.files.keys()].forEach((file) => {
          if (file === target || (options?.recursive === true && within(target, file))) entries.files.delete(file)
        })
        ;[...entries.directories].forEach((dir) => {
          if (dir === target || (options?.recursive === true && within(target, dir))) entries.directories.delete(dir)
        })
      })
    },
  })
}

export function memoryFileSystem(): Layer.Layer<FileSystem.FileSystem> {
  return Layer.effect(
    FileSystem.FileSystem,
    Path.Path.use((path) =>
      Effect.succeed(makeMemoryFileSystem(path, {files: new Map(), directories: new Set(['/'])})),
    ),
  ).pipe(Layer.provide(Path.layer))
}
