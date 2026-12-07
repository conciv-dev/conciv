import {LOG_REDACTION, observabilityErrors} from '@conciv/errors'
import type {RedactConfig} from 'evlog'
import {redactEvent, resolveRedactConfig} from 'evlog/toolkit'

function resolvedLogRedaction(): RedactConfig {
  const resolved = resolveRedactConfig(LOG_REDACTION)
  if (resolved === undefined) throw observabilityErrors.LOG_REDACTION_UNRESOLVED()
  return resolved
}

const RESOLVED_LOG_REDACTION = resolvedLogRedaction()

export function redactLogFields<Fields extends Readonly<Record<string, unknown>>>(fields: Fields): Fields {
  return Object.assign({}, fields, redactEvent(fields, RESOLVED_LOG_REDACTION))
}
