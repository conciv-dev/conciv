import type {EvlogError} from 'evlog'
import {Effect, type Scope} from 'effect'
import type {TextAdapter} from '../adapters.js'
import type {TtyCommand} from '@conciv/types/terminal-types'
import type {HarnessLoginStatus} from '@conciv/types/chat-types'
import type {ModelMessage} from '@conciv/types/chat-message-types'
import {catalogError, causeFrom, harnessErrors} from '@conciv/errors'
import type {HarnessCommand, HarnessCommandsContext, HarnessModel} from '@conciv/types/harness-types'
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

export type HarnessChatConfig = {
  adapter: TextAdapter

  mcpServers?: readonly string[]

  release?: Effect.Effect<void, EvlogError>
  modelOptions?: Record<string, unknown>
  prepare?: (messages: ModelMessage[]) => Effect.Effect<ModelMessage[], EvlogError>
  prepareMessages?: (messages: ModelMessage[]) => Promise<ModelMessage[]>
}

type ChatSetup = (deps: HarnessChatDeps) => Effect.Effect<HarnessChatConfig, EvlogError>

export function defineChatConfig(configure: ChatSetup) {
  return Object.assign(
    (deps: HarnessChatDeps) =>
      Effect.runPromise(
        configure(deps).pipe(
          Effect.map((config) => {
            const prepare = config.prepare
            if (!prepare) return config
            return {...config, prepareMessages: (messages: ModelMessage[]) => Effect.runPromise(prepare(messages))}
          }),
        ),
      ),
    {configure},
  )
}

export function resolveChatConfig(adapter: HarnessAdapter, deps: HarnessChatDeps) {
  if (adapter.chatConfig.configure) return adapter.chatConfig.configure(deps)
  return Effect.tryPromise({
    try: () => adapter.chatConfig(deps),
    catch: (cause) =>
      catalogError(cause) ?? harnessErrors.CHAT_CONFIG_FAILED({harness: adapter.id, ...causeFrom(cause)}),
  })
}

export function prepareChatMessages(config: HarnessChatConfig, messages: ModelMessage[]) {
  if (config.prepare) return config.prepare(messages)
  const prepare = config.prepareMessages
  if (!prepare) return Effect.succeed(messages)
  return Effect.tryPromise({
    try: () => prepare.call(config, messages),
    catch: (cause) => catalogError(cause) ?? harnessErrors.MESSAGE_PREPARATION_FAILED(causeFrom(cause)),
  })
}

type HarnessAdapterBase = {
  id: string
  binName: string

  displayName?: string

  chatConfig: ((deps: HarnessChatDeps) => Promise<HarnessChatConfig>) & {configure?: ChatSetup}

  queries?: Partial<HarnessQueries>
  models?: HarnessModels & {query?: HarnessQueries['models']}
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

export function interruptedBy<A, E>(query: Effect.Effect<A, E>, signal?: AbortSignal) {
  if (!signal) return query
  const aborted = Effect.callback<never>((resume) => {
    const interrupt = () => resume(Effect.interrupt)
    if (signal.aborted) return interrupt()
    signal.addEventListener('abort', interrupt, {once: true})
    return Effect.sync(() => signal.removeEventListener('abort', interrupt))
  })
  return Effect.raceFirst(query, aborted)
}

type HarnessQueries = {
  models: Effect.Effect<HarnessModel[], EvlogError>
  defaultModel: Effect.Effect<string, EvlogError>
  login: (refresh: boolean, scope?: Scope.Scope, signal?: AbortSignal) => Effect.Effect<HarnessLoginStatus, EvlogError>
  commands: (context: HarnessCommandsContext) => Effect.Effect<HarnessCommand[], EvlogError>
}

export function modelQueries(queries: Pick<HarnessQueries, 'models' | 'defaultModel'> & Partial<HarnessQueries>) {
  return {
    queries,
    models: Object.assign(({signal}: {signal?: AbortSignal} = {}) => Effect.runPromise(queries.models, {signal}), {
      query: queries.models,
    }),
    defaultModel: () => Effect.runPromise(queries.defaultModel),
  }
}

export function loginProbe(login: HarnessQueries['login']): HarnessLogin {
  return ({signal, refresh}) => Effect.runPromise(login(refresh ?? false, undefined, signal), {signal})
}

export function commandList(commands: HarnessQueries['commands']): HarnessCommands {
  return (context) => Effect.runPromise(commands(context))
}
