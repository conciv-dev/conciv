import {Effect} from 'effect'
import {parseInput} from '../util/parse-input.js'
import {z} from 'zod'
import {LogLevelSchema, type LogLevel} from '@conciv/types/config-types'
import {LogsQueryInput as QueryInput, LogWhere} from '@conciv/protocol'
import {LOG_FIELDS} from '@internal/logs-query/where'
import type {ConcivServerTool, ConcivToolContext} from './types.js'

export const SET_LOG_LEVEL = 'set_log_level'

const SetLogLevelInput = z.object({
  level: LogLevelSchema.describe('off, error, warn, info, debug or trace; it applies to the engine and the widget'),
})

export type SetLogLevelInput = z.infer<typeof SetLogLevelInput>

const PAGE_DATA_LEVELS: readonly LogLevel[] = ['info', 'debug', 'trace']

export function exposesPageData(input: SetLogLevelInput): boolean {
  return PAGE_DATA_LEVELS.includes(input.level)
}

export function setLogLevelTool(ctx: ConcivToolContext): ConcivServerTool {
  return {
    name: SET_LOG_LEVEL,
    description:
      'Turn conciv logs on or off while you debug: saves the logLevel setting for all projects (the lowest level the engine and the widget keep) and answers the level and redaction now in force, with where each comes from (env, project, global, config or default); a level set in CONCIV_LOG_LEVEL or for this project wins over it. Logs keep errors by default. Raising it above warn asks the user first, since widget logs can carry page data.',
    inputSchema: SetLogLevelInput,
    execute: (input) => parseInput(SetLogLevelInput, input).pipe(Effect.flatMap(ctx.setLogLevel)),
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
  where: LogWhere.optional().describe(
    `a CEL condition over the fields ${LOG_FIELDS.filter((field) => field !== 'data').join(', ')} and data (the other fields, read as data.name), e.g. level in ["error", "fatal"] && source == "client"; a row where a compared field is absent does not match (write has(data.name) for data, or data.?a.?b.orValue(...))`,
  ),
  text: QueryInput.shape.text.describe('matches the message and the text values in data, ignoring ASCII case'),
  limit: QueryInput.shape.limit,
})

export function logsQueryTool(ctx: ConcivToolContext): ConcivServerTool {
  return {
    name: LOGS_QUERY,
    description:
      'Read the conciv engine and widget logs the engine stored, newest first. Answers the engine log level and the events; the history already stored is readable with logging off, but nothing new is stored until set_log_level raises the level.',
    inputSchema: LogsQueryInput,
    execute: ctx.queryLogs,
  }
}
