import {Deferred, Effect, Queue, Stream, type Scope} from 'effect'
import {Log} from '@internal/log'
import type {EvlogError} from 'evlog'
import type {
  AccountInfo,
  ModelInfo,
  SDKControlInitializeResponse,
  SDKUserMessage,
  SlashCommand,
  Options,
} from '@anthropic-ai/claude-agent-sdk'
import type {HarnessLoginStatus} from '@conciv/types/chat-types'
import type {HarnessCommand, HarnessCommandsContext, HarnessModel} from '@conciv/types/harness-types'
import {onPath} from '../_shared/on-path.js'
import {CLAUDE_BIN, mcpServerConfig} from './args.js'
import {claudePluginDir} from './plugin-dir.js'
import {causeFrom, harnessErrors} from '@conciv/errors'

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

const probe = Effect.fn('core.harness.claudeProbe')(function* (options: Options & {env: ClaudeProbeEnv}) {
  if (!(yield* onPath(options.env.PATH ?? '', CLAUDE_BIN, options.cwd ?? process.cwd())))
    return yield* Effect.fail(harnessErrors.CLAUDE_NOT_INSTALLED())
  const {query} = yield* sdk
  const input = yield* Queue.unbounded<SDKUserMessage>()
  const prompt = yield* Stream.toAsyncIterableEffect(Stream.fromQueue(input))
  const abortController = new AbortController()
  const session = yield* Effect.acquireRelease(
    Effect.try({
      try: () => query({prompt, options: {...options, pathToClaudeCodeExecutable: CLAUDE_BIN, abortController}}),
      catch: probeFailed,
    }),
    (handle) =>
      Effect.try({
        try: () => {
          Queue.shutdownUnsafe(input)
          abortController.abort()
          handle.close()
        },
        catch: probeFailed,
      }).pipe(Effect.catch((cause) => Log.error('Closing the Claude probe failed', {cause}))),
  )
  return yield* Effect.tryPromise({try: () => session.initializationResult(), catch: probeFailed}).pipe(
    Effect.timeout(PROBE_START_TIMEOUT_MS),
    Effect.catchTag('TimeoutError', (cause) => Effect.fail(probeFailed(cause))),
  )
}, Effect.scoped)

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

export function claudeQueries(environment: () => ClaudeProbeEnv) {
  const commandsByCwd = new Map<string, HarnessCommand[]>()
  let held: SDKControlInitializeResponse | undefined
  let pending: Deferred.Deferred<SDKControlInitializeResponse, EvlogError> | undefined
  const listed = Effect.suspend(() => {
    if (pending) return Deferred.await(pending)
    const gate = Deferred.makeUnsafe<SDKControlInitializeResponse, EvlogError>()
    pending = gate
    return probe({cwd: process.cwd(), env: environment()}).pipe(
      Effect.filterOrFail(
        (init) => toHarnessModels(init.models).length > 0,
        () => harnessErrors.CLAUDE_NO_MODELS(),
      ),
      Effect.tap((init) =>
        Effect.sync(() => {
          held = init
        }),
      ),
      Effect.onExit((exit) =>
        Effect.sync(() => {
          pending = undefined
          Deferred.doneUnsafe(gate, exit)
        }),
      ),
    )
  })
  const models = Effect.gen(function* () {
    const init = held && !pending ? held : yield* listed
    return toHarnessModels(init.models)
  })
  const login = Effect.fn('core.harness.claudeLogin')(function* (
    refresh: boolean,
    owner?: Scope.Scope,
  ): Effect.fn.Return<HarnessLoginStatus, EvlogError> {
    if (!(yield* onPath(environment().PATH ?? '', CLAUDE_BIN, process.cwd())))
      return {loggedIn: false, message: harnessErrors.CLAUDE_NOT_INSTALLED.message}
    if (!held) return readLogin(yield* listed)
    const status = readLogin(held)
    if ((refresh || !status.loggedIn) && !pending) {
      const update = listed.pipe(Effect.catch((cause) => Log.error('Refreshing the Claude login failed', {cause})))
      if (owner) yield* Effect.forkIn(update, owner, {startImmediately: true})
      else yield* update
    }
    return status
  })
  const commands = Effect.fn('core.harness.claudeCommands')(function* (ctx: HarnessCommandsContext) {
    const cached = commandsByCwd.get(ctx.cwd)
    if (cached) return cached
    const options: Options & {env: ClaudeProbeEnv} = {cwd: ctx.cwd, env: environment(), permissionMode: 'acceptEdits'}
    if (ctx.mcpUrl) options.mcpServers = mcpServerConfig(ctx.mcpUrl, ctx.sessionId)
    const pluginDir = yield* claudePluginDir()
    if (pluginDir) options.plugins = [{type: 'local', path: pluginDir}]
    const init = yield* probe(options)
    if (!held && !pending && toHarnessModels(init.models).length > 0) held = init
    const result = init.commands.map(toHarnessCommand)
    commandsByCwd.set(ctx.cwd, result)
    return result
  })
  return {models, login, commands, defaultModel: Effect.succeed('opus')}
}
