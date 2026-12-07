import {Effect, Formatter, Logger} from 'effect'
import {invert} from 'es-toolkit'
import type {WideEvent} from 'evlog'
import type {EventLevel} from '@conciv/protocol'
import {redactLogFields} from '@conciv/errors'

export type LogLevel = EventLevel

export type LogEntry = {
  readonly level: LogLevel
  readonly message: string
  readonly attributes?: Readonly<Record<string, unknown>>
  readonly cause?: unknown
}

export type LogWriter = (entry: LogEntry) => void

export type LogOptions = {
  readonly emit: LogWriter
}

type Severity = Logger.Options<unknown>['logLevel']

const levels = {
  trace: 'Trace',
  debug: 'Debug',
  info: 'Info',
  warn: 'Warn',
  error: 'Error',
  fatal: 'Fatal',
} satisfies Record<LogLevel, Severity>

const levelNames: Partial<Record<Severity, LogLevel>> = invert(levels)

export function logAtLevel(level: LogLevel, message: string): Effect.Effect<void> {
  return Effect.logWithLevel(levels[level])(message)
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readDetails(data: readonly unknown[]): Readonly<Record<string, unknown>> | undefined {
  const [only] = data
  return data.length === 1 && isRecord(only) ? only : undefined
}

function readAttributes(
  entry: ReturnType<typeof Logger.formatStructured.log>,
  data: readonly unknown[],
  details: Readonly<Record<string, unknown>> | undefined,
) {
  const {cause: _cause, ...detailAttributes} = details ?? {}
  const spans = Object.keys(entry.spans).length > 0 ? {spans: entry.spans} : {}
  const rest = !details && data.length > 0 ? {data: data.length === 1 ? data[0] : data} : {}
  return {...entry.annotations, ...detailAttributes, ...spans, ...rest}
}

function readEntry(options: Logger.Options<unknown>, level: LogLevel): LogEntry {
  const entry = Logger.formatStructured.log(options)
  const values: readonly unknown[] = Array.isArray(entry.message) ? entry.message : [entry.message]
  const [message, ...data] = values
  const details = readDetails(data)
  const attributes = readAttributes(entry, data, details)
  const cause = entry.cause ?? details?.cause
  return {
    level,
    message: typeof message === 'string' ? message : Formatter.format(message),
    ...(Object.keys(attributes).length > 0 ? {attributes} : {}),
    ...(cause === undefined ? {} : {cause}),
  }
}

function redactEntry(entry: LogEntry): LogEntry {
  const {message, attributes, cause} = redactLogFields({
    message: entry.message,
    attributes: entry.attributes ?? {},
    cause: entry.cause === undefined ? undefined : describeError(entry.cause),
  })
  return {
    ...entry,
    message: typeof message === 'string' ? message : '',
    ...(entry.attributes === undefined || !isRecord(attributes) ? {} : {attributes}),
    ...(entry.cause === undefined ? {} : {cause}),
  }
}

function emitSafely(emit: LogWriter, entry: LogEntry): void {
  try {
    emit(entry)
  } catch {
    return
  }
}

function describeError(value: unknown): unknown {
  return value instanceof Error ? `${value.name}: ${value.message}${value.stack ? `\n${value.stack}` : ''}` : value
}

export function storeLogger(drain: (event: WideEvent) => void, environment: string, redacting: () => boolean) {
  return Logger.make((options) => {
    const level = levelNames[options.logLevel]
    if (!level) return
    const entry = readEntry(options, level)
    if (entry.attributes?.['source'] === 'client') return
    const {error, ...attributes} = entry.attributes ?? {}
    const failure = error ?? entry.cause
    const fields = {
      message: entry.message,
      ...attributes,
      ...(failure === undefined ? {} : {error: describeError(failure)}),
    }
    drain({
      timestamp: options.date.toISOString(),
      level,
      service: 'conciv-engine',
      environment,
      source: 'engine',
      ...(redacting() ? redactLogFields(fields) : fields),
    })
  })
}

export function hostLogger(emit: LogWriter, redacting: () => boolean) {
  return Logger.make((options) => {
    const level = levelNames[options.logLevel]
    if (!level) return
    const entry = readEntry(options, level)
    emitSafely(emit, redacting() ? redactEntry(entry) : entry)
  })
}
