import {execFile} from 'node:child_process'
import type {ConfigProvider} from 'effect'
import {readOptionalConfig} from '../_shared/optional-config.js'
import {type TextAdapter, codex as codexAdapter} from '../adapters/adapters.js'
import type {ChatEvent} from '@conciv/types/chat-event-types'
import type {HarnessLoginStatus} from '@conciv/types/chat-types'
import type {HarnessChatDeps, HarnessLogin} from '@conciv/types/harness-types'
import {defineHarness, type HarnessChatConfig} from '../_shared/contract.js'
import {codexHistory} from './history.js'
import {codexDefaultModel, codexModels, codexHome, codexUsesOpenaiLogin, type CodexLog} from './models.js'
import {definedEntries} from '../_shared/env.js'

const TANSTACK_MCP_SERVER_NAME = 'tanstack'

const approveTanstackToolsConfig = {
  [`mcp_servers.${TANSTACK_MCP_SERVER_NAME}.default_tools_approval_mode`]: '"approve"',
}

function effortConfig(effort: string | undefined): Record<string, string> {
  return effort === undefined ? {} : {model_reasoning_effort: `"${effort}"`}
}

export function codexRunAdapter(deps: HarnessChatDeps, model: string, toolCount: number): TextAdapter {
  return codexAdapter(model, {
    sandboxMode: 'workspace-write',
    approvalPolicy: 'never',
    config: {...(toolCount > 0 ? approveTanstackToolsConfig : {}), ...effortConfig(deps.effort)},
    env: definedEntries(deps.env),
  })
}

const RUN_SCOPED_FIELDS = ['toolCallId', 'messageId', 'parentMessageId'] as const

function runScopedChunk(chunk: ChatEvent, runId: string): ChatEvent {
  const scoped = RUN_SCOPED_FIELDS.flatMap((field) => {
    const value: unknown = Reflect.get(chunk, field)
    return typeof value === 'string' ? [[field, `${runId}:${value}`]] : []
  })
  return scoped.length === 0 ? chunk : {...chunk, ...Object.fromEntries(scoped)}
}

async function* runScopedStream(stream: AsyncIterable<ChatEvent>, runId: string): AsyncIterable<ChatEvent> {
  for await (const chunk of stream) yield runScopedChunk(chunk, runId)
}

function codexTurnAdapter(deps: HarnessChatDeps, model: string): TextAdapter {
  const chatStream: TextAdapter['chatStream'] = (options) => {
    const stream = codexRunAdapter(deps, model, options.tools?.length ?? 0).chatStream(options)
    return options.runId === undefined ? stream : runScopedStream(stream, options.runId)
  }
  return new Proxy(codexRunAdapter(deps, model, 0), {
    get: (target, key, receiver) => (key === 'chatStream' ? chatStream : Reflect.get(target, key, receiver)),
  })
}

const codexChatConfig = async (deps: HarnessChatDeps, logger: CodexLog): Promise<HarnessChatConfig> => ({
  adapter: codexTurnAdapter(deps, deps.model ?? (await codexDefaultModel(codexHome(deps.env), logger))),
  modelOptions: deps.resumeSessionId ? {sessionId: deps.resumeSessionId} : {},
})

const NOT_LOGGED_IN = 'Codex is not logged in. Run `codex login` in a terminal.'

const LOGIN_STATUS_TIMEOUT_MS = 30_000

type LoginStatusEnv = Record<string, string | undefined>

function readLoginStatus(env: LoginStatusEnv, signal: AbortSignal): Promise<HarnessLoginStatus> {
  const {promise, resolve, reject} = Promise.withResolvers<HarnessLoginStatus>()
  execFile('codex', ['login', 'status'], {env, signal, timeout: LOGIN_STATUS_TIMEOUT_MS}, (error, stdout, stderr) => {
    if (error === null) return resolve({loggedIn: true})
    if (`${stdout}${stderr}`.includes('Not logged in')) return resolve({loggedIn: false, message: NOT_LOGGED_IN})
    reject(error)
  })
  return promise
}

function codexLogin(home: string, path: string | undefined, logger: CodexLog): HarnessLogin {
  const seen = {loggedIn: false}
  const env = {...process.env, ...definedEntries({PATH: path}), CODEX_HOME: home}
  return async ({signal, refresh}) => {
    if (!(await codexUsesOpenaiLogin(home, logger))) return {loggedIn: true}
    if (seen.loggedIn && refresh !== true) return {loggedIn: true}
    const status = await readLoginStatus(env, signal)
    seen.loggedIn = status.loggedIn
    return status
  }
}

export function codex(provider: ConfigProvider.ConfigProvider, logger: CodexLog) {
  const home = codexHome({CODEX_HOME: readOptionalConfig(provider, 'CODEX_HOME')})
  return defineHarness({
    id: 'codex',
    binName: 'codex',
    displayName: 'Codex',
    capabilities: {
      resume: true,
      permissionGate: 'none',
      transcriptHistory: true,
      compaction: false,
      systemPrompt: 'flag',
      mcp: 'http',
      slashCommands: 'none',
      imageInput: false,
      init: 'none',
      login: 'probe',
    },
    chatConfig: (deps) => codexChatConfig(deps, logger),
    login: codexLogin(home, readOptionalConfig(provider, 'PATH'), logger),
    models: () => codexModels(home),
    defaultModel: () => codexDefaultModel(home, logger),
    history: codexHistory(home),
    resume: {command: ({nativeId}) => ({bin: 'codex', args: ['resume', nativeId]})},
  })
}
