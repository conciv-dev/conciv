import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Effect, FileSystem, Stream} from 'effect'

const CHUNK_BYTES = 262_144
const NEWLINE = 0x0a

export function foldJsonlFile<State>(
  path: string,
  initial: State,
  foldLine: (state: State, line: string, offset: number) => State,
  options: {signal?: AbortSignal} = {},
): Promise<State> {
  return Effect.runPromise(
    foldJsonlFileEffect(path, initial, foldLine, options).pipe(Effect.provide(NodeFileSystem.layer)),
    {signal: options.signal},
  )
}

export function foldJsonlFileEffect<State>(
  path: string,
  initial: State,
  foldLine: (state: State, line: string, offset: number) => State,
  options: {signal?: AbortSignal} = {},
) {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const carried: Buffer[] = []
    let lineStart = 0
    let position = 0
    let state = initial
    yield* fs.stream(path, {chunkSize: CHUNK_BYTES}).pipe(
      Stream.runForEach((bytes) =>
        Effect.suspend(() => {
          if (options.signal?.aborted) return Effect.interrupt
          const chunk = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
          let from = 0
          let newline = chunk.indexOf(NEWLINE, from)
          while (newline >= 0) {
            state = foldLine(
              state,
              Buffer.concat([...carried, chunk.subarray(from, newline)]).toString('utf8'),
              lineStart,
            )
            carried.length = 0
            lineStart = position + newline + 1
            from = newline + 1
            newline = chunk.indexOf(NEWLINE, from)
          }
          carried.push(chunk.subarray(from))
          position += chunk.byteLength
          return Effect.void
        }),
      ),
    )
    return foldLine(state, Buffer.concat(carried).toString('utf8'), lineStart)
  })
}
