import type * as ClaudeAgentSdk from '@anthropic-ai/claude-agent-sdk'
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
import {harnessErrors} from '@conciv/errors'
import {log} from 'evlog'

export function loadClaudeAgentSdk(): Promise<typeof ClaudeAgentSdk> {
  return import('@anthropic-ai/claude-agent-sdk')
}

type InputQueue = {end: () => void; stream: AsyncGenerator<SDKUserMessage>}

function makeInputQueue(): InputQueue {
  const waiters: ((r: IteratorResult<SDKUserMessage>) => void)[] = []
  const state = {done: false}
  function end(): void {
    state.done = true
    const w = waiters.shift()
    if (w) w({value: undefined, done: true})
  }
  async function* stream(): AsyncGenerator<SDKUserMessage> {
    while (!state.done) {
      const next = await new Promise<IteratorResult<SDKUserMessage>>((resolve) => waiters.push(resolve))
      if (next.done) return
      yield next.value
    }
  }
  return {end, stream: stream()}
}

function toHarnessCommand(command: SlashCommand): HarnessCommand {
  return {
    name: command.name,
    description: command.description,
    ...(command.argumentHint ? {argumentHint: command.argumentHint} : {}),
  }
}

const PROBE_START_TIMEOUT_MS = 30_000

async function claudeInstalled(env: ClaudeProbeEnv, cwd: string): Promise<boolean> {
  return onPath(env.PATH ?? '', CLAUDE_BIN, cwd)
}

async function probe(
  options: Options & {env: ClaudeProbeEnv},
  signal: AbortSignal,
): Promise<SDKControlInitializeResponse> {
  if (!(await claudeInstalled(options.env, options.cwd ?? process.cwd()))) throw harnessErrors.CLAUDE_NOT_INSTALLED()
  signal.throwIfAborted()
  const {query} = await loadClaudeAgentSdk()
  const input = makeInputQueue()
  const abortController = followSignal(AbortSignal.any([signal, AbortSignal.timeout(PROBE_START_TIMEOUT_MS)]))
  const session = query({
    prompt: input.stream,
    options: {...options, pathToClaudeCodeExecutable: CLAUDE_BIN, abortController},
  })
  try {
    return await session.initializationResult()
  } finally {
    input.end()
    void session.interrupt().catch(() => {})
  }
}

export type ClaudeProbeEnv = Record<string, string | undefined>

async function probeCommands(ctx: HarnessCommandsContext, env: ClaudeProbeEnv): Promise<SDKControlInitializeResponse> {
  const options: Options & {env: ClaudeProbeEnv} = {cwd: ctx.cwd, env, permissionMode: 'acceptEdits'}
  if (ctx.mcpUrl) options.mcpServers = mcpServerConfig(ctx.mcpUrl, ctx.sessionId)
  const pluginDir = await claudePluginDir()
  if (pluginDir) options.plugins = [{type: 'local', path: pluginDir}]
  return probe(options, AbortSignal.timeout(PROBE_START_TIMEOUT_MS))
}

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

function listedModels(models: ModelInfo[]): HarnessModel[] {
  const listed = toHarnessModels(models)
  if (listed.length === 0) throw harnessErrors.CLAUDE_NO_MODELS()
  return listed
}

type ProbeState =
  | {type: 'idle'}
  | {type: 'checking'; probe: Promise<SDKControlInitializeResponse>}
  | {type: 'held'; init: SDKControlInitializeResponse; refresh?: Promise<SDKControlInitializeResponse>}

function followSignal(signal: AbortSignal): AbortController {
  const controller = new AbortController()
  if (signal.aborted) controller.abort(signal.reason)
  signal.addEventListener('abort', () => controller.abort(signal.reason), {once: true})
  return controller
}

const NOT_LOGGED_IN = 'Claude Code is not logged in. Run `claude auth login` in a terminal.'

function isLoggedIn(account: AccountInfo): boolean {
  return account.tokenSource !== 'none' || account.apiKeySource !== undefined
}

function readLogin(init: SDKControlInitializeResponse): HarnessLoginStatus {
  return isLoggedIn(init.account) ? {loggedIn: true} : {loggedIn: false, message: NOT_LOGGED_IN}
}

export type ClaudeProbe = {
  models: (signal: AbortSignal) => Promise<HarnessModel[]>
  login: (refresh: boolean, signal: AbortSignal) => Promise<HarnessLoginStatus>
  commands: (ctx: HarnessCommandsContext) => Promise<HarnessCommand[]>
}

export function makeClaudeProbe(readEnv: () => ClaudeProbeEnv): ClaudeProbe {
  const state: {current: ProbeState} = {current: {type: 'idle'}}
  const commandsByCwd = new Map<string, HarnessCommand[]>()

  function rememberProbe(init: SDKControlInitializeResponse): void {
    if (state.current.type === 'idle' && toHarnessModels(init.models).length > 0) state.current = {type: 'held', init}
  }

  function probeListed(signal: AbortSignal): Promise<SDKControlInitializeResponse> {
    const before = state.current
    return probe({cwd: process.cwd(), env: readEnv()}, signal)
      .then((init) => {
        listedModels(init.models)
        return init
      })
      .then(
        (init) => {
          state.current = {type: 'held', init}
          return init
        },
        (error: unknown) => {
          state.current = before.type === 'held' ? {type: 'held', init: before.init} : {type: 'idle'}
          throw error
        },
      )
  }

  function startChecking(signal: AbortSignal): Promise<SDKControlInitializeResponse> {
    const pending = probeListed(signal)
    state.current = {type: 'checking', probe: pending}
    return pending
  }

  function refreshHeld(init: SDKControlInitializeResponse, signal: AbortSignal): void {
    const refresh = probeListed(signal)
    state.current = {type: 'held', init, refresh}
    refresh.catch((error: unknown) => {
      if (signal.aborted) return
      log.error({action: 'claude login', message: 'the background login check failed', error})
    })
  }

  function probed(signal: AbortSignal): Promise<SDKControlInitializeResponse> {
    const current = state.current
    if (current.type === 'checking') return current.probe
    if (current.type === 'held') return current.refresh ?? Promise.resolve(current.init)
    return startChecking(signal)
  }

  async function login(refresh: boolean, signal: AbortSignal): Promise<HarnessLoginStatus> {
    if (!(await claudeInstalled(readEnv(), process.cwd())))
      return {loggedIn: false, message: harnessErrors.CLAUDE_NOT_INSTALLED.message}
    const current = state.current
    if (current.type !== 'held') return readLogin(await probed(signal))
    const status = readLogin(current.init)
    if ((refresh || !status.loggedIn) && current.refresh === undefined) refreshHeld(current.init, signal)
    return status
  }

  async function commands(ctx: HarnessCommandsContext): Promise<HarnessCommand[]> {
    const cached = commandsByCwd.get(ctx.cwd)
    if (cached) return cached
    const init = await probeCommands(ctx, readEnv())
    rememberProbe(init)
    const listed = init.commands.map(toHarnessCommand)
    commandsByCwd.set(ctx.cwd, listed)
    return listed
  }

  return {
    models: (signal) => probed(signal).then((init) => listedModels(init.models)),
    login,
    commands,
  }
}
