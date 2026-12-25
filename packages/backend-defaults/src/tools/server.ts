import {Effect} from 'effect'
import {parseInput} from '../util/parse-input.js'
import {UiInputSchema} from '@conciv/types/ui-types'
import type {ConcivServerTool, ConcivToolContext} from './types.js'
import {concivUiToolDef} from './ui.js'
import {LOGS_QUERY, SET_LOG_LEVEL, logsQueryTool, setLogLevelTool} from './log-level.js'

function concivUiServerTool(ctx: ConcivToolContext): ConcivServerTool {
  return {
    name: concivUiToolDef.name,
    description: concivUiToolDef.description,
    inputSchema: UiInputSchema,
    execute: (input) => parseInput(UiInputSchema, input).pipe(Effect.flatMap(() => ctx.askUi())),
  }
}

export function concivSandboxTools(ctx: ConcivToolContext): ConcivServerTool[] {
  return [concivUiServerTool(ctx), setLogLevelTool(ctx), logsQueryTool(ctx)]
}

export function concivSandboxToolNames(): string[] {
  return [concivUiToolDef.name, SET_LOG_LEVEL, LOGS_QUERY]
}
