import {Effect, FileSystem} from 'effect'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {causeFrom, engineErrors} from '@conciv/errors'
import {EvlogError} from 'evlog'
import type {HarnessHistory} from '@conciv/types/harness-types'

type HistoryMethod = 'list' | 'meta' | 'messages' | 'tail' | 'withinProject' | 'transcriptRoot' | 'transcriptPath'
type Method<K extends HistoryMethod> = NonNullable<HarnessHistory[K]>
type HistoryOperations<E = EvlogError, R = never> = {
  [K in HistoryMethod]: (...args: Parameters<Method<K>>) => Effect.Effect<Awaited<ReturnType<Method<K>>>, E, R>
}
type HistoryInput = Pick<HistoryOperations<unknown, FileSystem.FileSystem>, 'list' | 'meta' | 'messages' | 'tail'> &
  Partial<
    Pick<HistoryOperations<unknown, FileSystem.FileSystem>, 'withinProject' | 'transcriptRoot' | 'transcriptPath'>
  > &
  Pick<HarnessHistory, 'contextTokens'>
type NativeHistory = HarnessHistory & {operations?: HistoryOperations}

function readFailed(step: string) {
  return (cause: unknown) =>
    EvlogError.isEvlogError(cause) && cause.code
      ? cause
      : engineErrors.TRANSCRIPT_READ_FAILED({step, ...causeFrom(cause)})
}

export function defineHistory(input: HistoryInput): NativeHistory {
  const operations: HistoryOperations = {
    list: (scope, page) =>
      input
        .list(scope, page)
        .pipe(Effect.provide(NodeFileSystem.layer), Effect.mapError(readFailed('list native sessions'))),
    meta: (cwd, id) =>
      input
        .meta(cwd, id)
        .pipe(Effect.provide(NodeFileSystem.layer), Effect.mapError(readFailed('read native session metadata'))),
    messages: (cwd, id, options) =>
      input
        .messages(cwd, id, options)
        .pipe(Effect.provide(NodeFileSystem.layer), Effect.mapError(readFailed('read native messages'))),
    tail: (cwd, id, options) =>
      input
        .tail(cwd, id, options)
        .pipe(Effect.provide(NodeFileSystem.layer), Effect.mapError(readFailed('load the native transcript'))),
    withinProject: (cwd, id) =>
      input
        .withinProject?.(cwd, id)
        .pipe(Effect.provide(NodeFileSystem.layer), Effect.mapError(readFailed('check the transcript project'))) ??
      Effect.succeed(true),
    transcriptRoot: (cwd) =>
      input
        .transcriptRoot?.(cwd)
        .pipe(Effect.provide(NodeFileSystem.layer), Effect.mapError(readFailed('resolve the transcript root'))) ??
      Effect.fail(engineErrors.TRANSCRIPT_PROJECT_FAILED()),
    transcriptPath: (cwd, id) =>
      input
        .transcriptPath?.(cwd, id)
        .pipe(Effect.provide(NodeFileSystem.layer), Effect.mapError(readFailed('resolve the transcript path'))) ??
      Effect.fail(engineErrors.TRANSCRIPT_PROJECT_FAILED()),
  }
  const history: NativeHistory = {
    operations,
    contextTokens: input.contextTokens,
    list: (scope, page) => Effect.runPromise(operations.list(scope, page)),
    meta: (cwd, id) => Effect.runPromise(operations.meta(cwd, id)),
    messages: (cwd, id, options) => Effect.runPromise(operations.messages(cwd, id, options), {signal: options?.signal}),
    tail: (cwd, id, options) => Effect.runPromise(operations.tail(cwd, id, options), {signal: options.signal}),
    withinProject: input.withinProject ? (cwd, id) => Effect.runPromise(operations.withinProject(cwd, id)) : undefined,
  }
  if (!input.transcriptPath || !input.transcriptRoot) return history
  return {
    ...history,
    transcriptPath: (cwd, id) => Effect.runPromise(operations.transcriptPath(cwd, id)),
    transcriptRoot: (cwd) => Effect.runPromise(operations.transcriptRoot(cwd)),
  }
}

export function historyOperations(history: NativeHistory): HistoryOperations {
  if (history.operations) return history.operations
  const {withinProject, transcriptPath, transcriptRoot} = history
  return {
    list: (scope, page) =>
      Effect.tryPromise({
        try: () => history.list(scope, page),
        catch: (cause) => engineErrors.SESSIONS_NOT_LISTED(causeFrom(cause)),
      }),
    meta: (cwd, id) =>
      Effect.tryPromise({try: () => history.meta(cwd, id), catch: readFailed('read native session metadata')}),
    messages: (cwd, id, options) =>
      Effect.tryPromise({
        try: (signal) =>
          history.messages(cwd, id, {signal: options?.signal ? AbortSignal.any([options.signal, signal]) : signal}),
        catch: readFailed('load the native transcript'),
      }),
    tail: (cwd, id, options) =>
      Effect.tryPromise({
        try: (signal) =>
          history.tail(cwd, id, {
            ...options,
            signal: options.signal ? AbortSignal.any([options.signal, signal]) : signal,
          }),
        catch: readFailed('load the native transcript'),
      }),
    withinProject: (cwd, id) =>
      withinProject
        ? Effect.tryPromise({
            try: () => withinProject.call(history, cwd, id),
            catch: (cause) =>
              EvlogError.isEvlogError(cause) && cause.code
                ? cause
                : engineErrors.TRANSCRIPT_PROJECT_FAILED(causeFrom(cause)),
          })
        : Effect.succeed(true),
    transcriptPath: (cwd, id) =>
      transcriptPath
        ? Effect.tryPromise({
            try: () => transcriptPath.call(history, cwd, id),
            catch: readFailed('resolve the transcript path'),
          })
        : Effect.fail(engineErrors.TRANSCRIPT_PROJECT_FAILED()),
    transcriptRoot: (cwd) =>
      transcriptRoot
        ? Effect.tryPromise({
            try: () => transcriptRoot.call(history, cwd),
            catch: readFailed('resolve the transcript root'),
          })
        : Effect.fail(engineErrors.TRANSCRIPT_PROJECT_FAILED()),
  }
}
