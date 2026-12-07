import type {LogLevel} from 'evlog'
import {z} from 'zod'
import {LogLevelSchema} from '@conciv/types/config-types'

export const LogLevels = z.object({
  engine: LogLevelSchema,
  widget: LogLevelSchema,
  redact: z.boolean(),
  dropped: z.number().int().nonnegative(),
})
export type LogLevels = z.infer<typeof LogLevels>

export const LogLevelScope = z.enum(['engine', 'widget', 'all'])
export type LogLevelScope = z.infer<typeof LogLevelScope>

export const SetLogLevelInput = z.object({level: LogLevelSchema, scope: LogLevelScope})
export type SetLogLevelInput = z.infer<typeof SetLogLevelInput>

export const SetLogRedactInput = z.object({redact: z.boolean()})
export type SetLogRedactInput = z.infer<typeof SetLogRedactInput>

const EVENT_LEVELS = {
  trace: 'trace',
  debug: 'debug',
  info: 'info',
  warn: 'warn',
  error: 'error',
  fatal: 'fatal',
} as const satisfies {[Level in LogLevel]: Level}

export const EventLevel = z.enum(EVENT_LEVELS)
export type EventLevel = z.infer<typeof EventLevel>

export const ClientLogEvent = z.object({
  level: EventLevel,
  timestamp: z.string().max(64),
  service: z.string().max(128),
  fields: z.record(z.string().max(256), z.unknown()),
})
export type ClientLogEvent = z.infer<typeof ClientLogEvent>

export const LogsWriteInput = z.object({events: z.array(ClientLogEvent).max(100)})
export type LogsWriteInput = z.infer<typeof LogsWriteInput>

export const LogSource = z.enum(['engine', 'client'])

export const LogData = z.record(z.string(), z.json())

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
  data: LogData.nullable(),
  createdAt: z.string(),
})
export type LogEvent = z.infer<typeof LogEvent>

export const LogField = z
  .string()
  .max(128)
  .regex(/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/)

export const LogWhere = z.string().max(4096)

const LogTime = z.iso.datetime({offset: true}).transform((time) => new Date(time).toISOString())

export const LogBucket = z.enum(['1m', '5m', '1h', '1d'])
export type LogBucket = z.infer<typeof LogBucket>

export const ROW_ORDER = ['timestamp', 'level', 'service', 'status', 'durationMs', 'path', 'message'] as const
export type RowField = (typeof ROW_ORDER)[number]

export function isRowField(field: string): field is RowField {
  return ROW_ORDER.some((row) => row === field)
}

export const LogOrder = z.object({by: LogField, dir: z.enum(['asc', 'desc'])})

type Ordered = {
  readonly order?: z.infer<typeof LogOrder> | undefined
  readonly groupBy?: readonly string[] | undefined
  readonly bucket?: string | undefined
}

function orderFits({order, groupBy = [], bucket}: Ordered): boolean {
  if (order === undefined) return true
  if (groupBy.length === 0 && bucket === undefined) return isRowField(order.by)
  return order.by === 'count' || order.by === 'bucket' || groupBy.includes(order.by)
}

export const LogsQueryInput = z
  .object({
    since: LogTime.optional(),
    until: LogTime.optional(),
    text: z.string().max(1024).optional(),
    where: LogWhere.optional(),
    groupBy: z.array(LogField).max(3).optional(),
    bucket: LogBucket.optional(),
    order: LogOrder.optional(),
    limit: z.number().int().min(1).max(2000).default(200),
    cursor: z.string().max(512).optional(),
  })
  .refine(orderFits, {
    message: `rows order by ${ROW_ORDER.join(', ')}; groups order by count, bucket or a groupBy key`,
    path: ['order'],
  })
export type LogsQueryInput = z.input<typeof LogsQueryInput>
export type LogsQuery = z.output<typeof LogsQueryInput>

export const LogGroup = z.object({
  keys: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
  bucket: z.string().nullable(),
  count: z.number(),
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
  since: LogTime.optional(),
  until: LogTime.optional(),
  where: LogWhere.optional(),
  key: LogField.optional(),
  limit: z.number().int().min(1).max(50).default(20),
})
export type LogsAttributesInput = z.input<typeof LogsAttributesInput>
export type LogsAttributes = z.output<typeof LogsAttributesInput>

export const LogsAttributesOutput = z.object({
  keys: z.array(z.object({key: z.string(), count: z.number()})),
  values: z.array(z.object({value: z.union([z.string(), z.number(), z.boolean()]), count: z.number()})),
})
export type LogsAttributesOutput = z.infer<typeof LogsAttributesOutput>

export const LogsTailInput = z.object({
  level: z.array(EventLevel).max(6).optional(),
  source: LogSource.optional(),
  where: LogWhere.optional(),
})
export type LogsTailInput = z.infer<typeof LogsTailInput>

export const LogsCleanupOutput = z.object({result: z.enum(['success', 'error']), deleted: z.number().int()})
export type LogsCleanupOutput = z.infer<typeof LogsCleanupOutput>
