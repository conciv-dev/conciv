import type {EvlogError} from 'evlog'
import {execFile} from 'node:child_process'
import {codexHistory} from './codex/history.js'
import {definedEntries} from './_shared/env.js'
import {type ConfigProvider, Effect} from 'effect'
import {causeFrom, harnessErrors} from '@conciv/errors'
import type {ChatEvent} from '@conciv/types/chat-event-types'
import {readOptionalConfig} from './_shared/optional-config.js'
import type {HarnessLoginStatus} from '@conciv/types/chat-types'
import type {HarnessChatDeps} from '@conciv/types/harness-types'
import type {ModelMessage} from '@conciv/types/chat-message-types'
import {codex as codexAdapter, type TextAdapter} from './adapters.js'
import {imageFileRefs, withImageFileRefs} from './_shared/image-refs.js'
import {defineChatConfig, defineHarness, loginProbe, modelQueries} from './_shared/contract.js'
import {codexDefaultModel, codexHome, type CodexLog, codexModels, codexUsesOpenaiLogin} from './codex/models.js'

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

const codexChatConfig = Effect.fn('core.harness.codexChatConfig')(function* (deps: HarnessChatDeps, logger: CodexLog) {
  return {
    adapter: codexTurnAdapter(deps, deps.model ?? (yield* codexDefaultModel(codexHome(deps.env), logger))),
    modelOptions: deps.resumeSessionId ? {sessionId: deps.resumeSessionId} : {},
    prepare: (messages: ModelMessage[]) => withImageFileRefs(deps, 'codex', messages, imageFileRefs),
  }
})

const NOT_LOGGED_IN = 'Codex is not logged in. Run `codex login` in a terminal.'

const LOGIN_STATUS_TIMEOUT_MS = 30_000

type LoginStatusEnv = Record<string, string | undefined>

function readLoginStatus(env: LoginStatusEnv) {
  return Effect.callback<HarnessLoginStatus, EvlogError>((resume, signal) => {
    const child = execFile(
      'codex',
      ['login', 'status'],
      {env, signal, timeout: LOGIN_STATUS_TIMEOUT_MS},
      (error, stdout, stderr) => {
        if (error === null) return resume(Effect.succeed({loggedIn: true}))
        if (`${stdout}${stderr}`.includes('Not logged in'))
          return resume(Effect.succeed({loggedIn: false, message: NOT_LOGGED_IN}))
        resume(Effect.fail(harnessErrors.LOGIN_NOT_CHECKED({harness: 'codex', ...causeFrom(error)})))
      },
    )
    return Effect.sync(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
    })
  })
}

function codexLogin(home: string, path: string | undefined, logger: CodexLog) {
  const seen = {loggedIn: false}
  const env = {...process.env, ...definedEntries({PATH: path}), CODEX_HOME: home}
  return Effect.fn('core.harness.codexLogin')(function* (
    refresh: boolean,
  ): Effect.fn.Return<HarnessLoginStatus, EvlogError> {
    if (!(yield* codexUsesOpenaiLogin(home, logger)) || (seen.loggedIn && !refresh)) return {loggedIn: true}
    const status = yield* readLoginStatus(env)
    seen.loggedIn = status.loggedIn
    return status
  })
}

export function codex(provider: ConfigProvider.ConfigProvider, logger: CodexLog) {
  const home = codexHome({CODEX_HOME: readOptionalConfig(provider, 'CODEX_HOME')})
  const login = codexLogin(home, readOptionalConfig(provider, 'PATH'), logger)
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
      imageInput: 'fileRef',
      init: 'none',
      login: 'probe',
    },
    chatConfig: defineChatConfig((deps) => codexChatConfig(deps, logger)),
    login: loginProbe(login),
    ...modelQueries({models: codexModels(home), defaultModel: codexDefaultModel(home, logger), login}),
    history: codexHistory(home),
    resume: {command: ({nativeId}) => ({bin: 'codex', args: ['resume', nativeId]})},
  })
}
