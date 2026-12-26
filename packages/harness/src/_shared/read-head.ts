import {Effect, FileSystem} from 'effect'

const HEAD_BYTES = 65_536
const NEWLINE = 0x0a

export const readHead = Effect.fn('core.history.readHead')(function* (path: string) {
  const fs = yield* FileSystem.FileSystem
  const file = yield* fs.open(path)
  const head = Buffer.allocUnsafe(HEAD_BYTES)
  const bytesRead = yield* file.read(head)
  const lastBreak = head.subarray(0, bytesRead).lastIndexOf(NEWLINE)
  return lastBreak < 0 ? '' : head.toString('utf8', 0, lastBreak + 1)
}, Effect.scoped)
