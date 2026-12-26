import {historyOperations} from './history.js'
import {Effect, FileSystem} from 'effect'
import {causeFrom, engineErrors} from '@conciv/errors'
import {whenMissing} from './when-missing.js'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {basename, dirname, isAbsolute, join, relative, resolve} from 'node:path'
import type {HarnessHistory} from '@conciv/types/harness-types'
import type {HarnessSessionId} from '@conciv/types/chat-types'

export function resolveRealPath(path: string) {
  return Effect.flatMap(FileSystem.FileSystem, (fs) => fs.realPath(path).pipe(Effect.catch(whenMissing(resolve(path)))))
}

function realLeaf(path: string) {
  return Effect.flatMap(FileSystem.FileSystem, (fs) =>
    fs.realPath(path).pipe(
      Effect.catchIf(
        (error) => error.reason._tag === 'NotFound',
        () => Effect.map(resolveRealPath(dirname(path)), (dir) => join(dir, basename(path))),
      ),
    ),
  )
}

function insideRoot(realRoot: string, realCandidate: string): string | null {
  const step = relative(realRoot, realCandidate)
  if (step === '' || step.startsWith('..') || isAbsolute(step)) return null
  return realCandidate
}

export function containedPath(root: string, candidate: string) {
  return Effect.map(
    Effect.all([resolveRealPath(root), realLeaf(candidate)], {concurrency: 2}),
    ([realRoot, realCandidate]) => insideRoot(realRoot, realCandidate),
  )
}

export function containedRealPath(realRoot: string, candidate: string) {
  return Effect.map(realLeaf(candidate), (realCandidate) => insideRoot(realRoot, realCandidate))
}

export const transcriptPathWithin = Effect.fn('core.history.resolveTranscript')(function* (
  history: HarnessHistory,
  cwd: string,
  sessionId: HarnessSessionId,
) {
  if (!history.transcriptPath) return null
  const operations = historyOperations(history)
  if (!(yield* operations.withinProject(cwd, sessionId))) return null
  const [root, path] = yield* Effect.all([operations.transcriptRoot(cwd), operations.transcriptPath(cwd, sessionId)], {
    concurrency: 2,
  })
  return yield* containedPath(root, path).pipe(
    Effect.mapError((cause) => engineErrors.TRANSCRIPT_PROJECT_FAILED(causeFrom(cause))),
  )
}, Effect.provide(NodeFileSystem.layer))
