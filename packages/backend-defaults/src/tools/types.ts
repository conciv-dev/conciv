import type {Effect} from 'effect'
import type {EvlogError} from 'evlog'
import {z} from 'zod'
import type {UiAnswer} from '@conciv/types/ui-types'
import type {EffectiveLogs, LogLevel} from '@conciv/types/config-types'
import type {SetLogLevelInput} from './log-level.js'

export type ConcivToolContext = {
  askUi: () => Effect.Effect<UiAnswer, EvlogError>
  setLogLevel: (input: SetLogLevelInput) => Effect.Effect<EffectiveLogs | {readonly refused: string}, EvlogError>
  queryLogs: (
    input: unknown,
  ) => Effect.Effect<{readonly level: LogLevel; readonly events: readonly unknown[]}, EvlogError>
}

export type ConcivServerTool = {
  name: string
  description: string
  inputSchema: z.ZodObject<z.ZodRawShape>
  execute: (input: unknown) => Effect.Effect<unknown, EvlogError>
}
