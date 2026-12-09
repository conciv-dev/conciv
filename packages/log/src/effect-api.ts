import {Cause, Effect, Predicate} from 'effect'
import {createError, EvlogError} from 'evlog'

export type LogFields = Readonly<Record<string, unknown>>

export type LogFailure = {readonly cause?: unknown} & LogFields

type Line = (...message: readonly unknown[]) => Effect.Effect<void>

type Failure = Cause.Fail<unknown> | Cause.Die

function annotated(line: Effect.Effect<void>, fields: LogFields | undefined): Effect.Effect<void> {
  return fields === undefined ? line : Effect.annotateLogs(line, fields)
}

function namedError(name: string, message: string): Error {
  const named = new Error(message)
  named.name = name
  return named
}

export function failureError(reason: Failure): Error {
  const value = Cause.isFailReason(reason) ? reason.error : reason.defect
  if (value instanceof Error) return value
  if (typeof value === 'string') return new Error(value)
  if (Predicate.hasProperty(value, '_tag') && typeof value._tag === 'string') return namedError(value._tag, value._tag)
  return namedError('UnknownError', 'A failure value that is not an Error was raised')
}

function sentenceError(message: string, failure: Error): EvlogError {
  if (!EvlogError.isEvlogError(failure)) return createError({message, cause: failure})
  const {code, status, why, fix, link} = failure
  return createError({message, cause: failure, code, status, why, fix, link})
}

function recorded(message: string, cause: Cause.Cause<unknown>): {cause: Cause.Cause<unknown>; fields: LogFields} {
  const failures = cause.reasons.filter(
    (reason): reason is Failure => Cause.isFailReason(reason) || Cause.isDieReason(reason),
  )
  const primary = failures.find(Cause.isFailReason) ?? failures.find(Cause.isDieReason)
  if (primary === undefined) return {cause, fields: {}}
  const suppressed = failures
    .filter((reason) => reason !== primary)
    .map((reason) => {
      const {name, message: text} = failureError(reason)
      return {name, message: text}
    })
  return {
    cause: Cause.fail(sentenceError(message, failureError(primary))),
    fields: suppressed.length > 0 ? {error: {suppressed}} : {},
  }
}

function withCause(write: Line, message: string, failure: LogFailure | undefined): Effect.Effect<void> {
  if (failure === undefined) return write(message)
  const {cause, ...fields} = failure
  if (cause === undefined) return annotated(write(message), fields)
  const recording = recorded(message, Cause.isCause(cause) ? cause : Cause.fail(cause))
  return annotated(write(message, recording.cause), {...fields, ...recording.fields})
}

function trace(message: string, fields?: LogFields): Effect.Effect<void> {
  return annotated(Effect.logTrace(message), fields)
}

function debug(message: string, fields?: LogFields): Effect.Effect<void> {
  return annotated(Effect.logDebug(message), fields)
}

function info(message: string, fields?: LogFields): Effect.Effect<void> {
  return annotated(Effect.logInfo(message), fields)
}

function warn(message: string, fields?: LogFields): Effect.Effect<void> {
  return annotated(Effect.logWarning(message), fields)
}

function error(message: string, failure?: LogFailure): Effect.Effect<void> {
  return withCause(Effect.logError, message, failure)
}

function fatal(message: string, failure?: LogFailure): Effect.Effect<void> {
  return withCause(Effect.logFatal, message, failure)
}

export const Log = {trace, debug, info, warn, error, fatal}
