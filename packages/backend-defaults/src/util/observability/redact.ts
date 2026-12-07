import {LOG_REDACTION} from '@conciv/errors'
import {redactEvent, resolveRedactConfig} from 'evlog/toolkit'

const RESOLVED_LOG_REDACTION = resolveRedactConfig(LOG_REDACTION) ?? LOG_REDACTION

export function redactLogFields(fields: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return redactEvent(fields, RESOLVED_LOG_REDACTION)
}
