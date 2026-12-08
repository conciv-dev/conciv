import {Cause, Effect} from 'effect'

export type LogFields = Readonly<Record<string, unknown>>

export type LogFailure = {readonly cause?: unknown} & LogFields

type Line = (...message: readonly unknown[]) => Effect.Effect<void>

function annotated(line: Effect.Effect<void>, fields: LogFields | undefined): Effect.Effect<void> {
  return fields === undefined ? line : Effect.annotateLogs(line, fields)
}

function withCause(write: Line, message: string, failure: LogFailure | undefined): Effect.Effect<void> {
  if (failure === undefined) return write(message)
  const {cause, ...fields} = failure
  if (cause === undefined) return annotated(write(message), fields)
  return annotated(write(message, Cause.isCause(cause) ? cause : Cause.fail(cause)), fields)
}

export function trace(message: string, fields?: LogFields): Effect.Effect<void> {
  return annotated(Effect.logTrace(message), fields)
}

export function debug(message: string, fields?: LogFields): Effect.Effect<void> {
  return annotated(Effect.logDebug(message), fields)
}

export function info(message: string, fields?: LogFields): Effect.Effect<void> {
  return annotated(Effect.logInfo(message), fields)
}

export function warn(message: string, fields?: LogFields): Effect.Effect<void> {
  return annotated(Effect.logWarning(message), fields)
}

export function error(message: string, failure?: LogFailure): Effect.Effect<void> {
  return withCause(Effect.logError, message, failure)
}

export function fatal(message: string, failure?: LogFailure): Effect.Effect<void> {
  return withCause(Effect.logFatal, message, failure)
}
