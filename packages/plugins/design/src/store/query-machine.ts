export * as QueryMachine from './query-machine.js'
import type {ASTNode} from '@marcbachmann/cel-js'
import {orderBy} from 'es-toolkit'
import type {StoredRecord} from './check-store.js'

export type Order = {readonly field: string; readonly dir: 'asc' | 'desc'}

export type Page = {readonly results: readonly unknown[]; readonly total: number; readonly next: string | null}

const SESSION_FIELD = 'session'
const DEFAULT_LIMIT = 100

function astNode(value: unknown): value is ASTNode {
  return typeof value === 'object' && value !== null && 'op' in value && 'args' in value
}

function childNodes(value: unknown): readonly ASTNode[] {
  if (astNode(value)) return [value]
  return Array.isArray(value) ? value.flatMap(childNodes) : []
}

export function namesSession(where: ASTNode | null): boolean {
  if (where === null) return false
  if (where.op === 'id') return where.args === SESSION_FIELD
  return childNodes(where.args).some(namesSession)
}

export function rowFields(record: StoredRecord): Record<string, unknown> {
  return {
    ...record.fields,
    seq: record.seq,
    session: record.session,
    frames: record.frames,
    round: record.round,
    at: record.at,
    image_mismatch: record.imageMismatch,
  }
}

export function celContext(row: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key, celValue(value)]))
}

function celValue(value: unknown): unknown {
  if (typeof value === 'number' && Number.isInteger(value)) return BigInt(value)
  if (Array.isArray(value)) return value.map(celValue)
  return value
}

export function plain(value: unknown): unknown {
  if (typeof value === 'bigint') return Number(value)
  if (value instanceof Map) return Object.fromEntries([...value].map(([key, inner]) => [String(key), plain(inner)]))
  if (Array.isArray(value)) return value.map(plain)
  if (typeof value === 'object' && value !== null)
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, plain(inner)]))
  return value
}

export function ordered(
  rows: readonly Readonly<Record<string, unknown>>[],
  order: readonly Order[] | undefined,
): Readonly<Record<string, unknown>>[] {
  const fields = order === undefined || order.length === 0 ? [{field: 'seq', dir: 'asc' as const}] : order
  return orderBy(
    [...rows],
    fields.map((each) => (row: Readonly<Record<string, unknown>>) => sortable(row[each.field])),
    fields.map((each) => each.dir),
  )
}

function sortable(value: unknown): string | number {
  if (typeof value === 'number') return value
  if (value === null || value === undefined) return ''
  return typeof value === 'string' ? value : JSON.stringify(value)
}

export function paged(results: readonly unknown[], limit: number | undefined, cursor: string | undefined): Page {
  const start = cursor === undefined ? 0 : Math.max(0, Number.parseInt(cursor, 10) || 0)
  const size = limit ?? DEFAULT_LIMIT
  const end = start + size
  return {
    results: results.slice(start, end),
    total: results.length,
    next: end < results.length ? String(end) : null,
  }
}
