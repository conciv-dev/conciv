import {z} from 'zod'
import {LogLevelSchema, type LogLevel} from '@conciv/types/config-types'
import type {ConcivServerTool, ConcivToolContext} from './types.js'

export const SET_LOG_LEVEL = 'set_log_level'

const SetLogLevelInput = z.object({
  level: LogLevelSchema.describe('off, error, warn, info, debug or trace'),
  scope: z
    .enum(['engine', 'widget', 'all'])
    .describe('engine logs, the widget (browser) logs, or both; widget logs can carry page data'),
})

export type SetLogLevelInput = z.infer<typeof SetLogLevelInput>

const PAGE_DATA_LEVELS: readonly LogLevel[] = ['info', 'debug', 'trace']

export function exposesPageData(input: SetLogLevelInput): boolean {
  return input.scope !== 'engine' && PAGE_DATA_LEVELS.includes(input.level)
}

export function setLogLevelTool(ctx: ConcivToolContext): ConcivServerTool {
  return {
    name: SET_LOG_LEVEL,
    description:
      'Turn conciv logs on or off while you debug: sets the lowest log level kept for the engine, the widget, or both, and answers the levels now in force. Logs keep errors by default. Raising the widget above warn asks the user first.',
    inputSchema: SetLogLevelInput,
    execute: async (input) => ctx.setLogLevel(SetLogLevelInput.parse(input)),
  }
}

export const LOGS_QUERY = 'logs_query'

const LogsQueryInput = z.object({
  since: z
    .string()
    .max(64)
    .optional()
    .describe('ISO-8601 time with an offset, e.g. 2026-12-04T10:00:00Z; only events at or after it'),
  until: z.string().max(64).optional().describe('ISO-8601 time with an offset; only events at or before it'),
  where: z
    .string()
    .max(4096)
    .optional()
    .describe(
      'a CEL condition over the fields id, timestamp, level, service, environment, source, message, method, path, status, durationMs, requestId, sessionId, error and data (the other fields, read as data.name), e.g. level in ["error", "fatal"] && source == "client"; a row where a compared field is absent does not match (write has(data.name) for data, or data.?a.?b.orValue(...))',
    ),
  text: z
    .string()
    .max(1024)
    .optional()
    .describe('matches the message and the text values in data, ignoring ASCII case'),
  limit: z.number().int().min(1).max(2000).default(200),
})

export type LogsQueryInput = z.infer<typeof LogsQueryInput>

export function logsQueryTool(ctx: ConcivToolContext): ConcivServerTool {
  return {
    name: LOGS_QUERY,
    description:
      'Read the conciv engine and widget logs the engine stored, newest first. Answers the engine log level and the events; the history already stored is readable with logging off, but nothing new is stored until set_log_level raises the level.',
    inputSchema: LogsQueryInput,
    execute: async (input) => ctx.queryLogs(LogsQueryInput.parse(input)),
  }
}
