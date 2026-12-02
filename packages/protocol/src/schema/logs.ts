import {z} from 'zod'
import {LogLevelSchema} from '@conciv/types/config-types'

export const LogLevels = z.object({
  engine: LogLevelSchema,
  widget: LogLevelSchema,
  dropped: z.number().int().nonnegative(),
})
export type LogLevels = z.infer<typeof LogLevels>

export const LogLevelScope = z.enum(['engine', 'widget', 'all'])
export type LogLevelScope = z.infer<typeof LogLevelScope>

export const SetLogLevelInput = z.object({level: LogLevelSchema, scope: LogLevelScope})
export type SetLogLevelInput = z.infer<typeof SetLogLevelInput>

export const ClientLogEvent = z.object({
  level: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']),
  timestamp: z.string().max(64),
  service: z.string().max(128),
  fields: z.record(z.string().max(256), z.unknown()),
})
export type ClientLogEvent = z.infer<typeof ClientLogEvent>

export const LogsWriteInput = z.object({events: z.array(ClientLogEvent).max(100)})
export type LogsWriteInput = z.infer<typeof LogsWriteInput>

export const LogSource = z.enum(['engine', 'client'])

export const EventLevel = z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal'])

export const LogEvent = z.object({
  id: z.string(),
  timestamp: z.string(),
  level: z.string(),
  service: z.string(),
  environment: z.string(),
  message: z.string().nullable(),
  method: z.string().nullable(),
  path: z.string().nullable(),
  status: z.number().nullable(),
  durationMs: z.number().nullable(),
  requestId: z.string().nullable(),
  source: z.string().nullable(),
  sessionId: z.string().nullable(),
  error: z.string().nullable(),
  data: z.string().nullable(),
  createdAt: z.string(),
})
export type LogEvent = z.infer<typeof LogEvent>

const FORBIDDEN_SEGMENTS: readonly string[] = ['__proto__', 'prototype', 'constructor']

export const LogField = z
  .string()
  .max(128)
  .regex(/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/)
  .refine((field) => field.split('.').every((segment) => !FORBIDDEN_SEGMENTS.includes(segment)), {
    message: 'a log field may not name __proto__, prototype or constructor',
  })

const LogScalar = z.union([z.string().max(1024), z.number(), z.boolean()])

function filterValueFits(op: string, value: unknown): boolean {
  if (op === 'exists') return value === undefined
  if (op === 'in') return Array.isArray(value)
  if (op === 'like' || op === 'startsWith') return typeof value === 'string'
  return value !== undefined && !Array.isArray(value)
}

export const LogFilter = z
  .object({
    field: LogField,
    op: z.enum(['=', '!=', '<', '<=', '>', '>=', 'in', 'like', 'startsWith', 'exists']),
    value: z.union([LogScalar, z.array(z.union([z.string().max(1024), z.number()])).max(100)]).optional(),
  })
  .refine((filter) => filterValueFits(filter.op, filter.value), {
    message: 'exists takes no value, in takes a list, like and startsWith take text, the rest take one value',
    path: ['value'],
  })
export type LogFilter = z.infer<typeof LogFilter>

export const LogMeasure = z.object({
  fn: z.enum(['count', 'count_unique', 'sum', 'avg', 'min', 'max', 'median', 'p75', 'p95', 'p99']),
  field: LogField.optional(),
})

export const LogHaving = z.object({
  measure: z.number().int().min(0).max(5),
  op: z.enum(['=', '!=', '<', '<=', '>', '>=']),
  value: z.number(),
})

export const LogBucket = z.enum(['1m', '5m', '1h', '1d'])

export const LogOrder = z.object({
  by: z.union([LogField, z.templateLiteral(['measure:', z.number().int().min(0).max(5)])]),
  dir: z.enum(['asc', 'desc']),
})

function measureIndexFits(by: string | undefined, measures: number): boolean {
  if (by === undefined || !by.startsWith('measure:')) return true
  return Number(by.slice('measure:'.length)) < measures
}

export const LogsQueryInput = z
  .object({
    since: z.string().max(64).optional(),
    until: z.string().max(64).optional(),
    text: z.string().max(1024).optional(),
    filters: z.array(LogFilter).max(20).optional(),
    groupBy: z.array(LogField).max(3).optional(),
    bucket: LogBucket.optional(),
    measures: z.array(LogMeasure).max(6).optional(),
    having: z.array(LogHaving).max(6).optional(),
    topN: z.number().int().min(1).max(20).optional(),
    order: LogOrder.optional(),
    limit: z.number().int().min(1).max(2000).default(200),
    cursor: z.string().max(512).optional(),
  })
  .refine((input) => input.topN === undefined || (input.bucket !== undefined && (input.groupBy?.length ?? 0) > 0), {
    message: 'topN needs a bucket and at least one groupBy field',
    path: ['topN'],
  })
  .refine((input) => (input.having ?? []).every((having) => having.measure < (input.measures?.length ?? 0)), {
    message: 'having names a measure the query does not have',
    path: ['having'],
  })
  .refine((input) => measureIndexFits(input.order?.by, input.measures?.length ?? 0), {
    message: 'order names a measure the query does not have',
    path: ['order'],
  })
export type LogsQueryInput = z.infer<typeof LogsQueryInput>

export const LogGroup = z.object({
  keys: z.record(z.string(), z.union([z.string(), z.number(), z.null()])),
  bucket: z.string().nullable(),
  values: z.array(z.number().nullable()),
  other: z.boolean(),
})
export type LogGroup = z.infer<typeof LogGroup>

export const LogsQueryOutput = z.object({
  level: LogLevelSchema,
  events: z.array(LogEvent),
  groups: z.array(LogGroup),
  next: z.string().nullable(),
})
export type LogsQueryOutput = z.infer<typeof LogsQueryOutput>

export const LogsAttributesInput = z.object({
  since: z.string().max(64).optional(),
  until: z.string().max(64).optional(),
  filters: z.array(LogFilter).max(20).optional(),
  key: LogField.optional(),
  limit: z.number().int().min(1).max(50).default(20),
})
export type LogsAttributesInput = z.infer<typeof LogsAttributesInput>

export const LogsAttributesOutput = z.object({
  keys: z.array(z.object({key: z.string(), count: z.number()})),
  values: z.array(z.object({value: z.union([z.string(), z.number(), z.boolean(), z.null()]), count: z.number()})),
})
export type LogsAttributesOutput = z.infer<typeof LogsAttributesOutput>

export const LogsTailInput = z.object({
  level: z.array(EventLevel).max(6).optional(),
  source: LogSource.optional(),
})

export const LogsCleanupOutput = z.object({result: z.enum(['success', 'error']), deleted: z.number().int()})
