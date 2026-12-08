import {partition} from 'es-toolkit'
import {EventLevel, type ClientLogEvent, type LogLevels} from '@conciv/protocol'
import type {StoredLogEvent} from './rows.js'

const FUTURE_LEEWAY_MS = 60_000

const TEXT_COLUMNS: readonly string[] = ['message', 'method', 'path', 'requestId', 'sessionId', 'error']

function storedTimestamp(timestamp: string, now: number): string {
  const time = Date.parse(timestamp)
  return Number.isNaN(time) || time > now + FUTURE_LEEWAY_MS
    ? new Date(now).toISOString()
    : new Date(time).toISOString()
}

function fitsColumn(key: string, value: unknown): boolean {
  if (key === 'status') return typeof value === 'number' && Number.isSafeInteger(value)
  if (key === 'durationMs') return typeof value === 'number' && Number.isFinite(value)
  return TEXT_COLUMNS.includes(key) && typeof value === 'string' && value.length > 0
}

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function number(value: unknown): number | null {
  return typeof value === 'number' ? value : null
}

function jsonSafe(_key: string, value: unknown): unknown {
  return typeof value === 'bigint' ? value.toString() : value
}

export function clientEventRow(event: ClientLogEvent, now: number, environment: string): StoredLogEvent {
  const {timestamp: _timestamp, level: _level, service: _service, environment: _environment, ...fields} = event.fields
  const [typed, rest] = partition(
    Object.entries(fields).filter(([, value]) => value !== undefined),
    ([key, value]) => fitsColumn(key, value),
  )
  const columns = Object.fromEntries(typed)
  return {
    id: crypto.randomUUID(),
    timestamp: storedTimestamp(event.timestamp, now),
    level: event.level,
    service: event.service,
    environment,
    message: text(columns['message']),
    method: text(columns['method']),
    path: text(columns['path']),
    status: number(columns['status']),
    durationMs: number(columns['durationMs']),
    requestId: text(columns['requestId']),
    source: 'client',
    sessionId: text(columns['sessionId']),
    error: text(columns['error']),
    data: rest.length > 0 ? JSON.stringify(Object.fromEntries(rest), jsonSafe) : null,
    createdAt: new Date(now).toISOString(),
  }
}

export function clientEventFields(event: ClientLogEvent, now: number): Readonly<Record<string, unknown>> {
  const {timestamp: _timestamp, level: _level, service: _service, environment: _environment, ...fields} = event.fields
  return {...fields, timestamp: storedTimestamp(event.timestamp, now), service: event.service, source: 'client'}
}

export function keptAtLevel(level: LogLevels['level'], event: Pick<ClientLogEvent, 'level'>): boolean {
  return level !== 'off' && EventLevel.options.indexOf(event.level) >= EventLevel.options.indexOf(level)
}
