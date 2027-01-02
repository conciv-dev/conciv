import type {EvlogError} from 'evlog'
import {Log} from '@internal/log/effect'
import {onPath} from '../_shared/on-path.js'
import {claudePluginDir} from './plugin-dir.js'
import {interruptedBy} from '../_shared/contract.js'
import {CLAUDE_BIN, mcpServerConfig} from './args.js'
import {causeFrom, harnessErrors} from '@conciv/errors'
import type {HarnessLoginStatus} from '@conciv/types/chat-types'
import {Context, Effect, Layer, Queue, Scope, Stream} from 'effect'
import type {HarnessCommand, HarnessCommandsContext, HarnessModel} from '@conciv/types/harness-types'
import type {
  AccountInfo,
  ModelInfo,
  Options,
  Query,
  SDKControlInitializeResponse,
  SDKUserMessage,
  SlashCommand,
} from '@anthropic-ai/claude-agent-sdk'

function probeFailed(cause: unknown) {
  return harnessErrors.CLAUDE_PROBE_FAILED(causeFrom(cause))
}
export const sdk = Effect.tryPromise({try: () => import('@anthropic-ai/claude-agent-sdk'), catch: probeFailed})

function toHarnessCommand(command: SlashCommand): HarnessCommand {
  return {
    name: command.name,
    description: command.description,
    ...(command.argumentHint ? {argumentHint: command.argumentHint} : {}),
  }
}

const PROBE_START_TIMEOUT_MS = 30_000

export type ClaudeProbeEnv = Record<string, string | undefined>

type ProbeOptions = Options & {env: ClaudeProbeEnv}

const ProbeSession = Context.Service<Query>('@conciv/ClaudeProbeSession')

const openProbe = Effect.fn('core.harness.openClaudeProbe')(function* (options: ProbeOptions) {
  if (!(yield* onPath(options.env.PATH ?? '', CLAUDE_BIN, options.cwd ?? process.cwd())))
    return yield* Effect.fail(harnessErrors.CLAUDE_NOT_INSTALLED())
  const {query} = yield* sdk
  const input = yield* Effect.acquireRelease(Queue.unbounded<SDKUserMessage>(), Queue.shutdown)
  const prompt = yield* Stream.toAsyncIterableEffect(Stream.fromQueue(input))
  const abortController = new AbortController()
  return yield* Effect.acquireRelease(
    Effect.try({
      try: () => query({prompt, options: {...options, pathToClaudeCodeExecutable: CLAUDE_BIN, abortController}}),
      catch: probeFailed,
    }),
    (handle) =>
      Effect.try({
        try: () => {
          abortController.abort()
          handle.close()
        },
        catch: probeFailed,
      }).pipe(Effect.catch((cause) => Log.error('Closing the Claude probe failed', {cause}))),
  )
})

const probe = Effect.fn('core.harness.claudeProbe')(function* (options: ProbeOptions) {
  const session = Layer.effect(ProbeSession, openProbe(options))
  return yield* ProbeSession.use((handle) =>
    Effect.tryPromise({try: () => handle.initializationResult(), catch: probeFailed}),
  ).pipe(
    Effect.provide(session),
    Effect.timeout(PROBE_START_TIMEOUT_MS),
    Effect.catchTag('TimeoutError', (cause) => Effect.fail(probeFailed(cause))),
  )
})

const CURRENT_GROUP = 'Claude'

const OLDER_GROUP = 'Older versions'

const PINNED_PREFIX = 'claude-'

function readFamily(value: string): string {
  return value.replace(PINNED_PREFIX, '').split(/[-[]/)[0] ?? value
}

function toHarnessModel(model: ModelInfo, aliasFamilies: ReadonlySet<string>): HarnessModel {
  const [version, ...summary] = model.description.split(' · ')
  const versioned = version !== undefined && summary.length > 0
  const superseded = model.value.startsWith(PINNED_PREFIX) && aliasFamilies.has(readFamily(model.value))
  return {
    id: model.value,
    name: versioned ? version : model.displayName,
    description: versioned ? summary.join(' · ') : model.description,
    group: superseded ? OLDER_GROUP : CURRENT_GROUP,
    ...(model.supportsEffort && model.supportedEffortLevels?.length ? {efforts: model.supportedEffortLevels} : {}),
  }
}

function toHarnessModels(models: ModelInfo[]): HarnessModel[] {
  const rows = models.filter((model) => model.value !== 'default')
  const aliasFamilies = new Set(
    rows.filter((model) => !model.value.startsWith(PINNED_PREFIX)).map((model) => readFamily(model.value)),
  )
  return rows.map((model) => toHarnessModel(model, aliasFamilies))
}

const NOT_LOGGED_IN = 'Claude Code is not logged in. Run `claude auth login` in a terminal.'

function isLoggedIn(account: AccountInfo): boolean {
  return account.tokenSource !== 'none' || account.apiKeySource !== undefined
}

function readLogin(init: SDKControlInitializeResponse): HarnessLoginStatus {
  return isLoggedIn(init.account) ? {loggedIn: true} : {loggedIn: false, message: NOT_LOGGED_IN}
}

type ProbeState = {
  configDir: string
  held?: SDKControlInitializeResponse
  pending?: {read: Effect.Effect<SDKControlInitializeResponse, EvlogError>; callers: number}
}

const ClaudeProbe = Context.Reference<{current?: ProbeState}>('@conciv/ClaudeProbe', {
  defaultValue: () => ({}),
})

export function claudeQueries(configDir: string, environment: () => ClaudeProbeEnv) {
  const commandsByCwd = new Map<string, HarnessCommand[]>()
  const current = Effect.map(ClaudeProbe, (cache) => {
    if (cache.current?.configDir !== configDir) cache.current = {configDir}
    return cache.current
  })
  const probeOnce = Effect.suspend(() => probe({cwd: process.cwd(), env: environment()})).pipe(
    Effect.filterOrFail(
      (init) => toHarnessModels(init.models).length > 0,
      () => harnessErrors.CLAUDE_NO_MODELS(),
    ),
  )
  const listed = (state: ProbeState, signal?: AbortSignal) =>
    Effect.acquireUseRelease(
      Effect.gen(function* () {
        if (!state.pending) {
          const shared = yield* Effect.cached(probeOnce)
          state.pending ??= {read: shared, callers: 0}
        }
        state.pending.callers++
        return state.pending
      }),
      ({read}) => interruptedBy(read, signal),
      (pending, exit) =>
        Effect.sync(() => {
          if (exit._tag === 'Success') state.held = exit.value
          if (--pending.callers === 0) state.pending = undefined
        }),
    )
  const models = Effect.gen(function* () {
    const state = yield* current
    const init = state.held && !state.pending ? state.held : yield* listed(state)
    return toHarnessModels(init.models)
  })
  const login = Effect.fn('core.harness.claudeLogin')(function* (
    refresh: boolean,
    owner?: Scope.Scope,
    signal?: AbortSignal,
  ): Effect.fn.Return<HarnessLoginStatus, EvlogError> {
    if (!(yield* onPath(environment().PATH ?? '', CLAUDE_BIN, process.cwd())))
      return {loggedIn: false, message: harnessErrors.CLAUDE_NOT_INSTALLED.message}
    const state = yield* current
    if (!state.held) return readLogin(yield* listed(state))
    const status = readLogin(state.held)
    if ((refresh || !status.loggedIn) && !state.pending) {
      const update = listed(state, signal).pipe(
        Effect.catch((cause) => Log.error('Refreshing the Claude login failed', {cause})),
      )
      if (owner) yield* Effect.forkIn(update, owner, {startImmediately: true})
      else {
        const scope = yield* Scope.make()
        yield* Effect.forkIn(update.pipe(Effect.onExit((exit) => Scope.close(scope, exit))), scope, {
          startImmediately: true,
        })
      }
    }
    return status
  })
  const commands = Effect.fn('core.harness.claudeCommands')(function* (ctx: HarnessCommandsContext) {
    const cached = commandsByCwd.get(ctx.cwd)
    if (cached) return cached
    const options: ProbeOptions = {cwd: ctx.cwd, env: environment(), permissionMode: 'acceptEdits'}
    if (ctx.mcpUrl) options.mcpServers = mcpServerConfig(ctx.mcpUrl, ctx.sessionId)
    const pluginDir = yield* claudePluginDir()
    if (pluginDir) options.plugins = [{type: 'local', path: pluginDir}]
    const init = yield* probe(options)
    const state = yield* current
    if (!state.held && !state.pending && toHarnessModels(init.models).length > 0) state.held = init
    const result = init.commands.map(toHarnessCommand)
    commandsByCwd.set(ctx.cwd, result)
    return result
  })
  return {models, login, commands, defaultModel: Effect.succeed('opus')}
}
