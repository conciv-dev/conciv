import {Effect, type Scope} from 'effect'
import type {EvlogError} from 'evlog'
import type {HarnessLoginStatus} from '@conciv/types/chat-types'
import type {HarnessCommand, HarnessCommandsContext, HarnessModel} from '@conciv/types/harness-types'
import type {TextAdapter} from '../adapters.js'
import type {ModelMessage} from '@conciv/types/chat-message-types'
import type {
  HarnessCapabilities,
  HarnessChatDeps,
  HarnessCommands,
  HarnessConnectContext,
  HarnessHistory,
  HarnessInit,
  HarnessLogin,
  HarnessModels,
  HarnessResume,
} from '@conciv/types/harness-types'
import type {TtyCommand} from '@conciv/types/terminal-types'

export type HarnessChatConfig = {
  adapter: TextAdapter
  modelOptions?: Record<string, unknown>
  prepareMessages?: (messages: ModelMessage[]) => Promise<ModelMessage[]>
}

type HarnessAdapterBase = {
  id: string
  binName: string

  displayName?: string

  chatConfig: (deps: HarnessChatDeps) => Promise<HarnessChatConfig>

  queries?: Partial<HarnessQueries>
  models?: HarnessModels
  defaultModel?: () => Promise<string>

  tty?: {command(ctx: HarnessConnectContext): TtyCommand}
}

export type HarnessAdapter = HarnessAdapterBase &
  (
    | {capabilities: HarnessCapabilities & {transcriptHistory: true}; history: HarnessHistory; resume: HarnessResume}
    | {capabilities: HarnessCapabilities & {transcriptHistory: false}; history?: undefined; resume?: undefined}
  ) &
  (
    | {capabilities: HarnessCapabilities & {slashCommands: 'live' | 'files'}; commands: HarnessCommands}
    | {capabilities: HarnessCapabilities & {slashCommands: 'none'}; commands?: undefined}
  ) &
  (
    | {capabilities: HarnessCapabilities & {init: 'files'}; init: HarnessInit}
    | {capabilities: HarnessCapabilities & {init: 'none'}; init?: undefined}
  ) &
  (
    | {capabilities: HarnessCapabilities & {login: 'probe'}; login: HarnessLogin}
    | {capabilities: HarnessCapabilities & {login: 'none'}; login?: undefined}
  )

export function defineHarness<T extends HarnessAdapter>(adapter: T): T {
  return adapter
}

type HarnessQueries = {
  models: Effect.Effect<HarnessModel[], EvlogError>
  defaultModel: Effect.Effect<string, EvlogError>
  login: (refresh: boolean, scope?: Scope.Scope) => Effect.Effect<HarnessLoginStatus, EvlogError>
  commands: (context: HarnessCommandsContext) => Effect.Effect<HarnessCommand[], EvlogError>
}

export function modelQueries(queries: Pick<HarnessQueries, 'models' | 'defaultModel'> & Partial<HarnessQueries>) {
  return {
    queries,
    models: ({signal}: {signal?: AbortSignal} = {}) => Effect.runPromise(queries.models, {signal}),
    defaultModel: () => Effect.runPromise(queries.defaultModel),
  }
}

export function loginProbe(login: HarnessQueries['login']): HarnessLogin {
  return ({signal, refresh}) => Effect.runPromise(login(refresh ?? false), {signal})
}

export function commandList(commands: HarnessQueries['commands']): HarnessCommands {
  return (context) => Effect.runPromise(commands(context))
}
