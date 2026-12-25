export {defineHarness, resolveChatConfig, prepareChatMessages} from './_shared/contract.js'
export type {HarnessAdapter, HarnessChatConfig} from './_shared/contract.js'
import {Effect, type ConfigProvider} from 'effect'
import {catalogError, causeFrom, harnessErrors, engineErrors} from '@conciv/errors'
import type {Log} from 'evlog'
import type {HarnessCommandsContext} from '@conciv/types/harness-types'
import type {HarnessLoginStatus} from '@conciv/types/chat-types'
import {interruptedBy, type HarnessAdapter} from './_shared/contract.js'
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

export function resolveHarnessModels(adapter: HarnessAdapter, {signal}: {signal: AbortSignal}) {
  const models = adapter.models
  return Promise.resolve(typeof models === 'function' ? models({signal}) : (models ?? []))
}

export const resolveHarnessModelsEffect = Effect.fn('core.sessions.harnessModels')(function* (
  adapter: HarnessAdapter,
  {signal}: {signal?: AbortSignal} = {},
) {
  const models = adapter.models
  if (models?.query) return yield* interruptedBy(models.query, signal)
  if (typeof models !== 'function') return models ?? []
  return yield* Effect.tryPromise({
    try: async (interrupted) => models({signal: signal ? AbortSignal.any([signal, interrupted]) : interrupted}),
    catch: (cause) =>
      catalogError(cause) ?? harnessErrors.MODELS_NOT_LISTED({harness: adapter.id, ...causeFrom(cause)}),
  })
})

export const resolveHarnessLogin = Effect.fn('core.sessions.harnessLogin')(function* (
  adapter: HarnessAdapter,
  options: {signal?: AbortSignal; refresh: boolean},
) {
  if (adapter.queries?.login)
    return yield* interruptedBy(adapter.queries.login(options.refresh, undefined, options.signal), options.signal)
  const login = adapter.login
  const loggedIn: HarnessLoginStatus = {loggedIn: true}
  if (!login) return loggedIn
  return yield* Effect.tryPromise({
    try: (signal) =>
      login.call(adapter, {
        signal: options.signal ? AbortSignal.any([options.signal, signal]) : signal,
        refresh: options.refresh,
      }),
    catch: (cause) =>
      catalogError(cause) ?? harnessErrors.LOGIN_NOT_CHECKED({harness: adapter.id, ...causeFrom(cause)}),
  })
})
export {historyOperations} from './_shared/history.js'

export const resolveDefaultModel = Effect.fn('core.sessions.defaultModel')(function* (adapter: HarnessAdapter) {
  if (adapter.queries?.defaultModel) return yield* adapter.queries.defaultModel
  if (!adapter.defaultModel) return null
  return yield* Effect.tryPromise({
    try: adapter.defaultModel.bind(adapter),
    catch: (cause) =>
      catalogError(cause) ?? harnessErrors.DEFAULT_MODEL_NOT_READ({harness: adapter.id, ...causeFrom(cause)}),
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
    catch: (cause) => catalogError(cause) ?? engineErrors.COMMAND_LIST_FAILED(causeFrom(cause)),
  })
})
