import {Cause, Layer, Logger, References} from 'effect'
import {log} from 'evlog'

type Severity = Logger.Options<unknown>['logLevel']

type Fields = Readonly<Record<string, unknown>>

const writers: Partial<Record<Severity, (fields: Fields) => void>> = {
  Trace: (fields) => log.trace(fields),
  Debug: (fields) => log.debug(fields),
  Info: (fields) => log.info(fields),
  Warn: (fields) => log.warn(fields),
  Error: (fields) => log.error(fields),
  Fatal: (fields) => log.fatal(fields),
}

function isRecord(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Error)
}

function readDetails(values: readonly unknown[]): Fields {
  const [only] = values
  if (values.length === 0) return {}
  if (values.length === 1 && only instanceof Error) return {error: only}
  if (values.length === 1 && isRecord(only)) return only
  return {data: values.length === 1 ? only : values}
}

function causeError(cause: Cause.Cause<unknown>): Fields {
  const reason = cause.reasons.find(Cause.isFailReason) ?? cause.reasons.find(Cause.isDieReason)
  if (reason === undefined) return {}
  return {error: Cause.isFailReason(reason) ? reason.error : reason.defect}
}

function readEvent(options: Logger.Options<unknown>, fields: Fields): Fields {
  const values: readonly unknown[] = Array.isArray(options.message) ? options.message : [options.message]
  const [first, ...rest] = values
  const titled = typeof first === 'string'
  return {
    ...fields,
    ...(titled ? {message: first} : {}),
    ...options.fiber.getRef(References.CurrentLogAnnotations),
    ...readDetails(titled ? rest : values),
    ...causeError(options.cause),
  }
}

export function evlogLogger(fields: Fields = {}): Logger.Logger<unknown, void> {
  return Logger.make((options) => writers[options.logLevel]?.(readEvent(options, fields)))
}

export function evlogLoggerLayer(fields: Fields = {}): Layer.Layer<never> {
  return Layer.mergeAll(
    Logger.layer([evlogLogger(fields)], {mergeWithExisting: false}),
    Layer.succeed(References.MinimumLogLevel, 'All'),
  )
}
