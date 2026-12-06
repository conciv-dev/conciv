import {AnyMap, originalPositionFor, type TraceMap} from '@jridgewell/trace-mapping'
import {Cache, Duration, Effect, Exit, FileSystem, Path} from 'effect'
import {Base64} from 'effect/encoding'
import type {RawFrame, SourceLoc} from '@conciv/protocol'
import {pageErrors} from './errors/errors.js'
import type {Disk} from './files.js'

const SERVER_PREFIX = /^about:\/\/React\/Server\//
const LOOPBACK_HOSTS: readonly string[] = ['localhost', '127.0.0.1', '::1', '[::1]']
const SOURCE_FETCH_TIMEOUT_MS = 5000
const SOURCE_MAP_CAPACITY = 64
const SOURCE_MAP_TIME_TO_LIVE = Duration.seconds(30)

function normalizeUrl(url: string): string {
  return url.replace(SERVER_PREFIX, '').split('?')[0] ?? url
}

function readFileInRoot(file: string, {fileSystem, path, root}: Disk) {
  return Effect.gen(function* () {
    const base = yield* fileSystem.realPath(root)
    const absolute = yield* fileSystem.realPath(path.resolve(base, file))
    if (absolute !== base && !absolute.startsWith(base + path.sep))
      return yield* Effect.fail(pageErrors.PATH_OUTSIDE_ROOT({path: file}))
    return yield* fileSystem.readFileString(absolute)
  })
}

function fetchLoopback(url: string) {
  return Effect.tryPromise(async (signal) => {
    if (!LOOPBACK_HOSTS.includes(new URL(url).hostname)) throw pageErrors.HOST_NOT_LOOPBACK({url})
    return (await fetch(url, {signal})).text()
  }).pipe(Effect.timeout(Duration.millis(SOURCE_FETCH_TIMEOUT_MS)))
}

function readUrl(url: string, disk: Disk): Effect.Effect<string, unknown> {
  const clean = normalizeUrl(url)
  if (clean.startsWith('file://'))
    return Effect.try(() => new URL(clean)).pipe(
      Effect.flatMap(disk.path.fromFileUrl),
      Effect.flatMap((file) => readFileInRoot(file, disk)),
    )
  if (clean.startsWith('http')) return fetchLoopback(clean)
  return readFileInRoot(clean, disk)
}

function loadSourceMap(chunkUrl: string, disk: Disk): Effect.Effect<string, unknown> {
  const clean = normalizeUrl(chunkUrl)
  return readUrl(chunkUrl, disk).pipe(
    Effect.flatMap((script) => {
      const reference = script.match(/\/\/[#@]\s*sourceMappingURL=([^\s'"]+)\s*$/m)
      if (!reference) return readUrl(clean + '.map', disk)
      const mapUrl = (reference[1] ?? '').trim()
      if (mapUrl.startsWith('data:'))
        return Effect.fromResult(Base64.decodeString(mapUrl.slice(mapUrl.indexOf('base64,') + 7)))
      return Effect.try(() => new URL(mapUrl, clean).href).pipe(Effect.flatMap((href) => readUrl(href, disk)))
    }),
  )
}

function firstPosition(traced: TraceMap, frame: RawFrame, line: number): SourceLoc | null {
  const position = [(frame.column ?? 1) - 1, frame.column ?? 0, 0]
    .map((column) => originalPositionFor(traced, {line, column: Math.max(0, column)}))
    .find((candidate) => candidate.source)
  if (!position?.source) return null
  return {file: position.source, line: position.line ?? line, column: position.column ?? 0}
}

function parseSourceMap(chunkUrl: string, disk: Disk): Effect.Effect<TraceMap, unknown> {
  return loadSourceMap(chunkUrl, disk).pipe(Effect.flatMap((map) => Effect.try((): TraceMap => new AnyMap(map))))
}

export const makeSymbolicator = Effect.fn('makeSymbolicator')(function* (options: {root: string}) {
  const disk = {fileSystem: yield* FileSystem.FileSystem, path: yield* Path.Path, root: options.root}
  const maps = yield* Cache.makeWith((chunkUrl: string) => parseSourceMap(chunkUrl, disk), {
    capacity: SOURCE_MAP_CAPACITY,
    timeToLive: (exit) => (Exit.isSuccess(exit) ? SOURCE_MAP_TIME_TO_LIVE : Duration.zero),
  })
  return {
    frames: (frames: readonly RawFrame[]): Effect.Effect<SourceLoc | null> =>
      Effect.gen(function* () {
        for (const frame of frames) {
          const {fileName, line} = frame
          if (fileName === undefined || line === undefined) continue
          const location = yield* Cache.get(maps, fileName).pipe(
            Effect.flatMap((traced) => Effect.try(() => firstPosition(traced, frame, line))),
            Effect.orElseSucceed(() => null),
          )
          if (location && !location.file.includes('node_modules')) return location
        }
        return null
      }),
  }
})

export type Symbolicator = Effect.Success<ReturnType<typeof makeSymbolicator>>
