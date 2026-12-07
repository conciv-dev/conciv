import {isPlainObject} from 'es-toolkit'
import {LOG_REDACTION, observabilityErrors} from '@conciv/errors'
import type {RedactConfig} from 'evlog'
import {redactEvent, resolveRedactConfig} from 'evlog/toolkit'

function resolvedLogRedaction(): RedactConfig {
  const resolved = resolveRedactConfig(LOG_REDACTION)
  if (resolved === undefined) throw observabilityErrors.LOG_REDACTION_UNRESOLVED()
  return resolved
}

const RESOLVED_LOG_REDACTION = resolvedLogRedaction()

function redactValues<Fields extends Readonly<Record<string, unknown>>>(fields: Fields): Fields {
  return Object.assign({}, fields, redactEvent(fields, RESOLVED_LOG_REDACTION))
}

function maskedError(error: Error): Error {
  const {message, stack} = redactValues({message: error.message, stack: error.stack})
  return Object.assign(new Error(message), {name: error.name, stack})
}

const CIRCULAR = '[Circular]'

function acyclic(value: unknown, ancestors: readonly object[]): unknown {
  if (typeof value !== 'object' || value === null || value instanceof Error || ArrayBuffer.isView(value)) return value
  if (ancestors.includes(value)) return CIRCULAR
  const inner = [...ancestors, value]
  if (Array.isArray(value)) return value.map((item) => acyclic(item, inner))
  const entries = Object.entries(value)
  if (entries.length === 0) return value
  return Object.fromEntries(entries.map(([key, item]) => [key, acyclic(item, inner)]))
}

function maskErrors(original: unknown, redacted: unknown): unknown {
  if (original instanceof Error) return maskedError(original)
  if (!isPlainObject(original) || !isPlainObject(redacted)) return redacted
  return Object.fromEntries(
    Object.entries(redacted).map(([key, value]) => {
      const inner = original[key]
      return [key, inner instanceof Error ? maskedError(inner) : value]
    }),
  )
}

export function redactLogFields<Fields extends Readonly<Record<string, unknown>>>(fields: Fields): Fields {
  const safe = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, acyclic(value, [fields])]))
  const redacted = Object.entries(redactEvent(safe, RESOLVED_LOG_REDACTION))
  return Object.assign(
    {},
    fields,
    Object.fromEntries(redacted.map(([key, value]) => [key, maskErrors(safe[key], value)])),
  )
}
