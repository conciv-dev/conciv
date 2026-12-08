import {Cause, Context, Layer, Logger, References, Tracer} from 'effect'
import {log, type LogLevel} from 'evlog'

type Severity = Logger.Options<unknown>['logLevel']

type Fields = Readonly<Record<string, unknown>>

export type EvlogWrite = (level: LogLevel, fields: Fields) => void

const LEVELS: Partial<Record<Severity, LogLevel>> = {
  Trace: 'trace',
  Debug: 'debug',
  Info: 'info',
  Warn: 'warn',
  Error: 'error',
  Fatal: 'fatal',
}

function writeGlobal(level: LogLevel, fields: Fields): void {
  log[level](fields)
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

function reasonValue(reason: Cause.Fail<unknown> | Cause.Die): unknown {
  return Cause.isFailReason(reason) ? reason.error : reason.defect
}

function causeError(cause: Cause.Cause<unknown>): Fields {
  const failures = cause.reasons.filter(
    (reason): reason is Cause.Fail<unknown> | Cause.Die => Cause.isFailReason(reason) || Cause.isDieReason(reason),
  )
  const primary = failures.find(Cause.isFailReason) ?? failures.find(Cause.isDieReason)
  if (primary === undefined) return {}
  const suppressed = failures.filter((reason) => reason !== primary).map(reasonValue)
  return {error: reasonValue(primary), ...(suppressed.length > 0 ? {suppressed} : {})}
}

function readSpanIds(options: Logger.Options<unknown>): Fields {
  const span = options.fiber.cache.span
  if (span === undefined || Context.get(span.annotations, Tracer.DisablePropagation)) return {}
  return {traceId: span.traceId.padStart(32, '0'), spanId: span.spanId}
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
    ...readSpanIds(options),
  }
}

export function evlogLogger(fields: Fields = {}, write: EvlogWrite = writeGlobal): Logger.Logger<unknown, void> {
  return Logger.make((options) => {
    const level = LEVELS[options.logLevel]
    if (level !== undefined) write(level, readEvent(options, fields))
  })
}

export function evlogLoggerLayer(fields: Fields = {}, write: EvlogWrite = writeGlobal): Layer.Layer<never> {
  return Layer.mergeAll(
    Logger.layer([evlogLogger(fields, write)], {mergeWithExisting: false}),
    Layer.succeed(References.MinimumLogLevel, 'All'),
  )
}
