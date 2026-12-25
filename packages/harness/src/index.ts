export {defineHarness} from './_shared/contract.js'
export type {HarnessAdapter, HarnessChatConfig} from './_shared/contract.js'
import {Effect, type ConfigProvider} from 'effect'
import {causeFrom, harnessErrors} from '@conciv/errors'
import type {Log} from 'evlog'
import type {HarnessLoginStatus} from '@conciv/types/chat-types'
import type {HarnessAdapter} from './_shared/contract.js'
import {claude} from './claude.js'
import {codex} from './codex.js'
import {geminiCli} from './gemini-cli/gemini-cli.js'
import {opencode} from './opencode.js'
import {pi} from './pi.js'

export {lastUserModelText, lastUserImages} from './_shared/text-adapter.js'
export {containedPath, transcriptPathWithin} from './_shared/contained-path.js'
export {foldJsonlFile} from './_shared/fold-jsonl-file.js'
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
