import type {ChatMessage} from '@conciv/types/chat-message-types'
import type {TranscriptCursor, TranscriptPage} from '@conciv/types/harness-types'
import {Effect, FileSystem} from 'effect'
import {harnessErrors} from '@conciv/errors'

const CHUNK_BYTES = 262_144
const NEWLINE = 0x0a

type ScannedLine<Line> = {line: Line; boundary: boolean; first: boolean}

export function tailLines<Line>(source: {
  path: string
  end: number | null
  limit: number
  signal?: AbortSignal
  scan: (line: string, offset: number) => ScannedLine<Line> | null
  fold: (lines: Line[]) => ChatMessage[]
  cursor: (line: Line, offset: number) => TranscriptCursor
}) {
  return Effect.scoped(
    Effect.gen(function* () {
      const segment: Line[] = []
      const page: {messages: ChatMessage[]} = {messages: []}
      const scan = (line: string, offset: number): TranscriptPage | null => {
        const scanned = source.scan(line, offset)
        if (scanned === null) return null
        segment.push(scanned.line)
        if (scanned.first) return finish()
        if (!scanned.boundary) return null
        page.messages = [...source.fold(segment.splice(0).toReversed()), ...page.messages]
        if (page.messages.length >= source.limit && offset > 0) {
          return {messages: page.messages, earlier: source.cursor(scanned.line, offset)}
        }
        return null
      }
      function finish(): TranscriptPage {
        return {messages: [...source.fold(segment.toReversed()), ...page.messages], earlier: null}
      }
      const fs = yield* FileSystem.FileSystem
      const file = yield* fs.open(source.path)
      const size = Number((yield* file.stat).size)
      const checkAbort = Effect.suspend(() => (source.signal?.aborted ? Effect.interrupt : Effect.void))
      const carried: Buffer[] = []
      let position = Math.min(source.end ?? size, size)
      while (position > 0) {
        yield* checkAbort
        const start = Math.max(0, position - CHUNK_BYTES)
        const chunk = Buffer.allocUnsafe(position - start)
        const bytesRead = yield* file.read(chunk, {position: BigInt(start)})
        if (bytesRead < chunk.byteLength) return yield* Effect.fail(harnessErrors.FILE_SHRANK({path: source.path}))
        const found = scanChunk(chunk, start, carried, scan)
        if (found) return found
        position = start
      }
      yield* checkAbort
      return scan(Buffer.concat(carried).toString('utf8'), 0) ?? finish()
    }),
  )
}

function scanChunk(
  chunk: Buffer,
  start: number,
  carried: Buffer[],
  scan: (line: string, offset: number) => TranscriptPage | null,
) {
  let lineEnd = chunk.byteLength
  let newline = chunk.lastIndexOf(NEWLINE, lineEnd - 1)
  while (newline >= 0) {
    const found = scan(
      Buffer.concat([chunk.subarray(newline + 1, lineEnd), ...carried]).toString('utf8'),
      start + newline + 1,
    )
    if (found) return found
    carried.length = 0
    lineEnd = newline
    newline = lineEnd > 0 ? chunk.lastIndexOf(NEWLINE, lineEnd - 1) : -1
  }
  carried.unshift(chunk.subarray(0, lineEnd))
  return null
}
