export {defineHarness, resolveChatConfig, prepareChatMessages} from './_shared/contract.js'
export type {HarnessAdapter, HarnessChatConfig} from './_shared/contract.js'
import {Effect, type ConfigProvider} from 'effect'
import {causeFrom, harnessErrors, engineErrors} from '@conciv/errors'
import {EvlogError, type Log} from 'evlog'
import type {HarnessCommandsContext} from '@conciv/types/harness-types'
import type {HarnessLoginStatus} from '@conciv/types/chat-types'
import type {HarnessAdapter} from './_shared/contract.js'
import {claude} from './claude.js'
import {codex} from './codex.js'
import {geminiCli} from './gemini-cli/gemini-cli.js'
import {opencode} from './opencode.js'
import {pi} from './pi.js'

export {lastUserModelText, lastUserImages} from './_shared/text-adapter.js'
export {containedPath, transcriptPathWithin} from './_shared/contained-path.js'
export {foldJsonlFile, foldJsonlFileEffect} from './_shared/fold-jsonl-file.js'
export {onPath} from './_shared/on-path.js'

export type HarnessRegistry = {
  get(id: string): HarnessAdapter | undefined
  list(): HarnessAdapter[]
}

export function harnessRegistry(provider: ConfigProvider.ConfigProvider, logger: Log): HarnessRegistry {
  const adapters: HarnessAdapter[] = [
    claude(provider),
    codex(provider, logger),
    geminiCli,
    opencode(provider),
    pi(provider),
  ]
  return {
    get: (id) => adapters.find((adapter) => adapter.id === id),
    list: () => [...adapters],
  }
}

export const resolveHarnessModels = Effect.fn('core.sessions.harnessModels')(function* (
  adapter: HarnessAdapter,
  {signal}: {signal?: AbortSignal} = {},
) {
  if (adapter.queries?.models) return yield* interruptedBy(adapter.queries.models, signal)
  const models = adapter.models
  if (typeof models !== 'function') return models ?? []
  return yield* Effect.tryPromise({
    try: async (interrupted) => models({signal: signal ? AbortSignal.any([signal, interrupted]) : interrupted}),
    catch: (cause) => harnessErrors.MODELS_NOT_LISTED({harness: adapter.id, ...causeFrom(cause)}),
  })
})

export const resolveHarnessLogin = Effect.fn('core.sessions.harnessLogin')(function* (
  adapter: HarnessAdapter,
  options: {signal?: AbortSignal; refresh: boolean},
) {
  if (adapter.queries?.login) return yield* interruptedBy(adapter.queries.login(options.refresh), options.signal)
  const login = adapter.login
  const loggedIn: HarnessLoginStatus = {loggedIn: true}
  if (!login) return loggedIn
  return yield* Effect.tryPromise({
    try: (signal) =>
      login.call(adapter, {
        signal: options.signal ? AbortSignal.any([options.signal, signal]) : signal,
        refresh: options.refresh,
      }),
    catch: (cause) => harnessErrors.LOGIN_NOT_CHECKED({harness: adapter.id, ...causeFrom(cause)}),
  })
})
export {historyOperations} from './_shared/history.js'

function interruptedBy<A, E>(query: Effect.Effect<A, E>, signal?: AbortSignal) {
  if (!signal) return query
  const aborted = Effect.callback<never>((resume) => {
    const interrupt = () => resume(Effect.interrupt)
    if (signal.aborted) return interrupt()
    signal.addEventListener('abort', interrupt, {once: true})
    return Effect.sync(() => signal.removeEventListener('abort', interrupt))
  })
  return Effect.raceFirst(query, aborted)
}

export const resolveDefaultModel = Effect.fn('core.sessions.defaultModel')(function* (adapter: HarnessAdapter) {
  if (adapter.queries?.defaultModel) return yield* adapter.queries.defaultModel
  if (!adapter.defaultModel) return null
  return yield* Effect.tryPromise({
    try: adapter.defaultModel.bind(adapter),
    catch: (cause) => harnessErrors.DEFAULT_MODEL_NOT_READ({harness: adapter.id, ...causeFrom(cause)}),
  })
})

export const resolveHarnessCommands = Effect.fn('core.sessions.commands')(function* (
  adapter: HarnessAdapter,
  context: HarnessCommandsContext,
) {
  if (adapter.queries?.commands) return yield* adapter.queries.commands(context)
  const commands = adapter.commands
  if (!commands) return []
  return yield* Effect.tryPromise({
    try: () => commands(context),
    catch: (cause) =>
      EvlogError.isEvlogError(cause) && cause.code ? cause : engineErrors.COMMAND_LIST_FAILED(causeFrom(cause)),
  })
})
