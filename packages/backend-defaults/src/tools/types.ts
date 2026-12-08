import {z} from 'zod'
import type {UiAnswer} from '@conciv/types/ui-types'
import type {EffectiveLogs, LogLevel} from '@conciv/types/config-types'
import type {SetLogLevelInput} from './log-level.js'

export type ConcivToolContext = {
  askUi: () => Promise<UiAnswer>
  setLogLevel: (input: SetLogLevelInput) => Promise<EffectiveLogs | {readonly refused: string}>
  queryLogs: (input: unknown) => Promise<{readonly level: LogLevel; readonly events: readonly unknown[]}>
}

export type ConcivServerTool = {
  name: string
  description: string
  inputSchema: z.ZodObject<z.ZodRawShape>
  execute: (input: unknown) => Promise<unknown>
}
