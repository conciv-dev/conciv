import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Effect, FileSystem, Result} from 'effect'
import {ChatEventType, sessionRunEvent, type ChatEvent, type RunLifecycle} from '@conciv/types/chat-event-types'
import {tokenUsageToSnapshot, toTokenUsage, type UsageSnapshot} from '@conciv/types/usage-types'
import {
  PromptPresentationSchema,
  SyntheticMetadataSchema,
  type ContentPart,
  type ModelMessage,
} from '@conciv/types/chat-message-types'
import type {Turn, TurnHooks} from './ai.js'
import {
  resolveDefaultModel,
  foldJsonlFile,
  historyOperations,
  resolveHarnessLogin,
  transcriptPathWithin,
} from '@conciv/harness'
import {isEqual, once} from 'es-toolkit'
import {
  ChatContentPartSchema,
  isHarnessSessionId,
  SessionId,
  type HarnessSessionId,
  type ReasoningEffort,
} from '@conciv/types/chat-types'
import type {HarnessAdapter} from '@conciv/harness'
import type {EngineRuntime} from './engine/lib/logging.js'
import type {HarnessPermissionAsk, HarnessPermissionVerdict} from '@conciv/types/harness-types'
import type * as CodeModeCatalog from './core/codemode/catalog.js'
import type {PluginHooks} from '@conciv/backend-app-api'
import type {UiChannel} from './approvals.js'
import {chatToolSet, type CodeCapability} from './code-mode.js'
import {normalizedChunk, toolNameNormalizer, type TranscriptImporter} from './transcript.js'
import {aiErrors, sessionErrors, causeFrom, engineErrors} from '@conciv/errors'
import type {EvlogError} from 'evlog'
import {Log} from '@internal/log'

export type SessionRow = {
  model: string | null
  effort: ReasoningEffort | null
  nativeId: HarnessSessionId | null
  cwd: string
  harnessKind: string
  deletedAt: number | null
}

export type SessionPort = {
  row: (sessionId: SessionId) => Effect.Effect<SessionRow | null, EvlogError>
  ensure: (sessionId: SessionId) => Effect.Effect<void, EvlogError>
  recordNativeId: (
    sessionId: SessionId,
    harnessId: string,
    nativeId: HarnessSessionId,
  ) => Effect.Effect<void, EvlogError>
  recordUsage: (sessionId: SessionId, usage: UsageSnapshot) => Effect.Effect<void, EvlogError>
  recordContextTokens: (sessionId: SessionId, contextTokens: number) => Effect.Effect<void, EvlogError>
  recordActivity: (sessionId: SessionId, title: string, at: number) => Effect.Effect<void, EvlogError>
  onRunStart: (sessionId: SessionId) => Effect.Effect<void>
  onRunEnd: (sessionId: SessionId, run: RunLifecycle) => Effect.Effect<void, EvlogError>
  publish: (sessionId: SessionId, chunk: ChatEvent) => void
}

export type SystemPromptSources = {systemPromptFile?: string; systemPromptText?: string}

export type InstructionReset = 'keep' | 'reset'

export type PluginInstructions = {initial: string; update: string; told: () => Promise<void>}

export type SessionPrompt = PluginHooks.Domains['session']['prompt']

export type RequestHookName = 'context' | 'compaction'

export type SessionRequest = Omit<PluginHooks.Domains['session']['compaction'], 'sessionId' | 'model' | 'agent'> & {
  sessionId: SessionId
  model: {id: string; providerId: string; variant?: string}
}

type PromptFile = NonNullable<SessionPrompt['prompt']['files']>[number]

export type TurnDeps = {
  cwd: string
  harnessFor: (sessionId: SessionId) => Effect.Effect<HarnessAdapter, EvlogError>
  harnessEnv: (sessionId?: SessionId) => NodeJS.ProcessEnv
  systemPrompt: SystemPromptSources
  sessions: SessionPort
  toolNames: (sessionId: SessionId) => Effect.Effect<ReadonlySet<string>, EvlogError>
  capabilities: (sessionId: SessionId) => Effect.Effect<CodeCapability[], EvlogError>
  prompt: (event: SessionPrompt, signal: AbortSignal) => Promise<SessionPrompt>
  promptHooked: () => Promise<boolean>
  context: (name: RequestHookName, request: SessionRequest, signal: AbortSignal) => Promise<SessionRequest>
  pluginInstructions: (
    sessionId: SessionId,
    reset: InstructionReset,
    inventory: CodeModeCatalog.Inventory | undefined,
  ) => Promise<PluginInstructions>
  runtime: EngineRuntime
  askPermission: (
    sessionId: SessionId,
    ask: HarnessPermissionAsk,
    signal: AbortSignal,
  ) => Promise<HarnessPermissionVerdict>
}

export const COMPACT_FALLBACK_PROMPT =
  'Summarize our conversation so far as concisely as you can: the key decisions, the current state, and any open threads, so we can continue with less context.'

const TITLE_MAX_CHARS = 120

export const buildSystemText = Effect.fn('core.sessions.systemPrompt')(function* (
  sources: SystemPromptSources,
  mode: HarnessAdapter['capabilities']['systemPrompt'],
) {
  if (mode === 'none') return ''
  if (mode !== 'file' || sources.systemPromptFile === undefined) return sources.systemPromptText ?? ''
  const fs = yield* FileSystem.FileSystem
  return yield* fs.readFileString(sources.systemPromptFile).pipe(
    Effect.catch((cause) =>
      Log.error('[chat] the system prompt file is unreadable, using the inline text', {
        file: sources.systemPromptFile,
        cause,
      }).pipe(Effect.as(sources.systemPromptText ?? '')),
    ),
  )
}, Effect.provide(NodeFileSystem.layer))

function ownRow(harness: HarnessAdapter, row: SessionRow | null): SessionRow | null {
  return row?.harnessKind === harness.id ? row : null
}

const resumableToken = Effect.fn('core.history.resumableToken')(function* (
  deps: TurnDeps,
  harness: HarnessAdapter,
  row: SessionRow | null,
) {
  if (row === null || row.harnessKind !== harness.id || !harness.capabilities.resume || row.nativeId === null)
    return null
  const token = row.nativeId
  const history = harness.history
  if (!history) return token
  if (!history.transcriptPath) return (yield* historyOperations(history).withinProject(deps.cwd, token)) ? token : null
  const path = yield* transcriptPathWithin(history, deps.cwd, token)
  if (path === null) return null
  const fs = yield* FileSystem.FileSystem
  return (yield* Effect.isSuccess(fs.access(path))) ? token : null
}, Effect.provide(NodeFileSystem.layer))

function mintedSessionId(chunk: ChatEvent): HarnessSessionId | null {
  if (chunk.type !== ChatEventType.CUSTOM || !chunk.name.endsWith('.session-id')) return null
  const value = chunk.value
  if (typeof value !== 'object' || value === null || !('sessionId' in value)) return null
  return isHarnessSessionId(value.sessionId) ? value.sessionId : null
}

function promptFile(part: ContentPart): PromptFile[] {
  if (part.type !== 'image' && part.type !== 'document') return []
  if (part.source.type === 'data') return [{uri: `data:${part.source.mimeType};base64,${part.source.value}`}]
  return [{uri: part.source.value}]
}

function promptEvent(sessionId: SessionId, messageId: string, message: ModelMessage): SessionPrompt {
  const parts = contentParts(message.content)
  const text = parts.flatMap((part) => (part.type === 'text' ? [part.content] : [])).join('\n')
  const files = parts.flatMap(promptFile)
  return {
    sessionId,
    messageId,
    prompt: {text, ...(files.length === 0 ? {} : {files})},
    ...(message.metadata === undefined ? {} : {metadata: message.metadata}),
    delivery: 'queue',
  }
}

const DATA_URI = /^data:([^;,]+);base64,(.*)$/s

function attachmentPart(file: PromptFile): ContentPart {
  const [, mimeType, value] = DATA_URI.exec(file.uri) ?? []
  if (mimeType === undefined || value === undefined)
    throw aiErrors.ATTACHMENT_URI_UNSUPPORTED({uri: file.uri.slice(0, 64)})
  const part: ContentPart = mimeType.startsWith('image/')
    ? {type: 'image', source: {type: 'data', mimeType, value}}
    : {type: 'document', source: {type: 'data', mimeType, value}}
  if (!ChatContentPartSchema.safeParse(part).success) throw aiErrors.ATTACHMENT_INVALID({mimeType})
  return part
}

function promptedMessage(message: ModelMessage, event: SessionPrompt): ModelMessage {
  const text: ContentPart[] = event.prompt.text === '' ? [] : [{type: 'text', content: event.prompt.text}]
  return {...message, content: [...text, ...(event.prompt.files ?? []).map(attachmentPart)], metadata: event.metadata}
}

function askedMessages(turn: Turn, messages: ModelMessage[], harness: HarnessAdapter): ModelMessage[] {
  if (turn.kind === 'compact') return [...messages, compactPrompt(harness)]
  return messages
}

function compactPrompt(harness: HarnessAdapter): ModelMessage {
  return {role: 'user', content: harness.capabilities.compaction ? '/compact' : COMPACT_FALLBACK_PROMPT}
}

function contentParts(content: ModelMessage['content']): ContentPart[] {
  if (typeof content === 'string') return [{type: 'text', content}]
  return content ?? []
}

function withUpdate(messages: ModelMessage[], update: string): ModelMessage[] {
  const lastUser = messages.findLastIndex((message) => message.role === 'user')
  const target = messages[lastUser]
  if (update === '' || target === undefined) return messages
  return messages.with(lastUser, {
    ...target,
    content: [{type: 'text', content: `${update}\n\n`}, ...contentParts(target.content)],
  })
}

function newToRun(turn: Turn, messages: ModelMessage[]): ModelMessage[] {
  const lastUser = Math.max(
    messages.findLastIndex((message) => message.role === 'user'),
    0,
  )
  const delivered = turn.kind === 'chat' ? turn.delivered : []
  const promoted = messages
    .slice(0, lastUser)
    .filter((message) => message.id !== undefined && delivered.includes(message.id))
  return [...promoted, ...messages.slice(lastUser)]
}

function readText(message: ModelMessage | undefined): string {
  const content = message?.content
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.flatMap((part) => (part.type === 'text' ? [part.content] : [])).join(' ')
}

function isBlank(message: ModelMessage): boolean {
  const hasParts = Array.isArray(message.content) && message.content.some((part) => part.type !== 'text')
  return !hasParts && readText(message).trim() === ''
}

function titleText(message: ModelMessage | undefined): string {
  const display = PromptPresentationSchema.safeParse(message?.metadata)
  if (!display.success) return readText(message).trim()
  return display.data.displayText.trim() || display.data.comments[0]?.label.trim() || ''
}

function typedByUser(message: ModelMessage): boolean {
  return message.role === 'user' && !SyntheticMetadataSchema.safeParse(message.metadata).success
}

export function firstUserTitle(messages: readonly ModelMessage[]): string {
  return titleText(messages.find(typedByUser)).slice(0, TITLE_MAX_CHARS)
}

const recordContext = Effect.fn('core.history.recordContext')(function* (deps: TurnDeps, sessionId: SessionId) {
  const harness = yield* deps.harnessFor(sessionId)
  const history = harness.history
  const row = yield* deps.sessions.row(sessionId)
  const nativeId = row?.harnessKind === harness.id ? row.nativeId : null
  if (!history?.contextTokens || !history.transcriptPath || nativeId === null) return
  const lineTokens = history.contextTokens
  const path = yield* transcriptPathWithin(history, deps.cwd, nativeId)
  const fs = yield* FileSystem.FileSystem
  if (path === null || !(yield* Effect.isSuccess(fs.access(path)))) return
  const contextTokens = yield* foldJsonlFile<number | undefined>(
    path,
    undefined,
    (found, line) => lineTokens(line) ?? found,
  ).pipe(
    Effect.mapError((cause) =>
      engineErrors.TRANSCRIPT_READ_FAILED({step: 'count context tokens', ...causeFrom(cause)}),
    ),
  )
  if (contextTokens !== undefined) yield* deps.sessions.recordContextTokens(sessionId, contextTokens)
}, Effect.provide(NodeFileSystem.layer))

export const sessionDeleted = Effect.fn('core.sessions.deleted')(function* (
  sessions: SessionPort,
  sessionId: SessionId,
) {
  const row = yield* sessions.row(sessionId)
  return row !== null && row.deletedAt !== null
})

export function deletedSessionError(sessionId: SessionId): EvlogError {
  return sessionErrors.DELETED({sessionId, internal: {sessionId}})
}

const refuseLoggedOut = Effect.fn('core.sessions.requireLogin')(function* (
  harness: HarnessAdapter,
  signal: AbortSignal,
) {
  const login = yield* Effect.result(resolveHarnessLogin(harness, {signal, refresh: false}))
  if (Result.isFailure(login)) {
    return yield* Log.error('[chat] checking the harness login failed, the turn runs', {
      harness: harness.id,
      cause: login.failure,
    })
  }
  if (!login.success.loggedIn) return yield* Effect.fail(aiErrors.HARNESS_LOGGED_OUT({message: login.success.message}))
})

export function turnHooks(
  deps: TurnDeps,
  context: {ui: UiChannel; transcripts: TranscriptImporter; codeMode: boolean},
): TurnHooks {
  return {
    admit: async (turn) => {
      const sessionId = SessionId.parse(turn.threadId)
      if (await deps.runtime.runInCurrentUnit(sessionDeleted(deps.sessions, sessionId)))
        throw deletedSessionError(sessionId)
      await deps.runtime.runInCurrentUnit(deps.sessions.ensure(sessionId))
    },
    plan: async (turn, runSignal) => {
      const sessionId = SessionId.parse(turn.threadId)
      const harness = await deps.runtime.runInCurrentUnit(deps.harnessFor(sessionId))
      await deps.runtime.runUnit('harness.login', refuseLoggedOut(harness, runSignal))
      const systemText = await deps.runtime.runInCurrentUnit(
        buildSystemText(deps.systemPrompt, harness.capabilities.systemPrompt),
      )
      const row = await deps.runtime.runInCurrentUnit(deps.sessions.row(sessionId))
      const own = ownRow(harness, row)
      const model = own?.model ?? null
      const resumeSessionId = await deps.runtime.runInCurrentUnit(resumableToken(deps, harness, row))
      const reset: InstructionReset = turn.kind === 'compact' || resumeSessionId === null ? 'reset' : 'keep'
      const instructions = Promise.withResolvers<PluginInstructions>()
      const normalizer = once(async () =>
        toolNameNormalizer(await deps.runtime.runInCurrentUnit(deps.toolNames(sessionId))),
      )
      const toolSet = async () =>
        chatToolSet(
          await deps.runtime.runInCurrentUnit(deps.capabilities(sessionId)),
          {
            sessionId,
            agentId: sessionId,
            model,
            origin: 'chat',
            client: null,
            clientSession: null,
            browserTabId: turn.browserTabId,
          },
          context.codeMode,
          deps.runtime,
        )
      const config = await harness.chatConfig({
        cwd: deps.cwd,
        sessionId,
        askPermission: (ask) => deps.askPermission(sessionId, ask, runSignal),
        resumeSessionId,
        model: model ?? undefined,
        effort: own?.effort ?? undefined,
        env: deps.harnessEnv(sessionId),
        kind: turn.kind,
      })
      return {
        adapter: config.adapter,
        modelOptions: config.modelOptions,
        systemPrompts: async () => [systemText, (await instructions.promise).initial].filter((text) => text !== ''),
        context: async (request, signal) => {
          const event = await deps.context(
            turn.kind === 'compact' ? 'compaction' : 'context',
            {
              sessionId,
              model: {id: config.adapter.model, providerId: harness.id, ...(own?.effort ? {variant: own.effort} : {})},
              system: request.system.map((text) => ({type: 'text', text})),
              messages: request.messages,
              options: request.options,
            },
            signal,
          )
          return {
            system: event.system.map((part) => part.text),
            messages: event.messages,
            options: event.options,
            ...(turn.kind !== 'compact' || event.result === undefined ? {} : {result: event.result}),
          }
        },
        tools: toolSet,
        setup: async () => {
          await deps.runtime.runInCurrentUnit(deps.sessions.onRunStart(sessionId))
          await deps.runtime.runInCurrentUnit(context.transcripts.sync(sessionId))
          const {inventory} = await toolSet()
          await normalizer()
          instructions.resolve(deps.pluginInstructions(sessionId, reset, inventory))
        },
        prompt: async (message, signal) => {
          if (turn.kind !== 'chat' || message.id === undefined) return message
          if (!(await deps.promptHooked())) return message
          const event = promptEvent(sessionId, message.id, message)
          const prompted = await deps.prompt(structuredClone(event), signal)
          if (isEqual(prompted, event)) return message
          return promptedMessage(message, prompted)
        },
        expand: async (messages) => {
          const lastUser = messages.findLast((message) => message.role === 'user')
          if (turn.kind === 'chat' && lastUser !== undefined && isBlank(lastUser)) {
            throw aiErrors.MESSAGE_EMPTY()
          }
          return messages
        },
        providerMessages: async (messages) => {
          const asked = askedMessages(turn, messages, harness)
          const prepared = resumeSessionId === null ? asked : newToRun(turn, asked)
          const told = withUpdate(prepared, (await instructions.promise).update)
          return (await config.prepareMessages?.(told)) ?? told
        },
        chunk: async (chunk) => {
          const shaped =
            chunk.type === ChatEventType.TOOL_CALL_START ? normalizedChunk(chunk, await normalizer()) : chunk
          if (chunk.type === ChatEventType.RUN_FINISHED) await (await instructions.promise).told()
          if (chunk.type === ChatEventType.RUN_FINISHED && chunk.finishReason !== 'tool_calls') {
            await deps.runtime.runInCurrentUnit(recordContext(deps, sessionId))
          }
          if (shaped.type === ChatEventType.TOOL_CALL_START) {
            context.ui.noteToolCall(sessionId, shaped.toolCallId, shaped.toolCallName)
          }
          const minted = mintedSessionId(shaped)
          if (minted !== null)
            await deps.runtime.runInCurrentUnit(deps.sessions.recordNativeId(sessionId, harness.id, minted))
          return [shaped]
        },
      }
    },
    usage: async (turn, reported) => {
      const sessionId = SessionId.parse(turn.threadId)
      const usage = toTokenUsage(reported)
      if (usage === undefined) return
      await deps.runtime.runInCurrentUnit(
        Effect.gen(function* () {
          const modelId =
            (yield* deps.sessions.row(sessionId))?.model ??
            (yield* resolveDefaultModel(yield* deps.harnessFor(sessionId)))
          yield* deps.sessions.recordUsage(sessionId, {
            ...tokenUsageToSnapshot(usage, modelId ?? undefined),
            ...(modelId === null ? {} : {modelId}),
          })
        }),
      )
    },
    started: (turn) =>
      deps.sessions.publish(SessionId.parse(turn.threadId), sessionRunEvent.create({runId: turn.runId})),
    end: (turn, run) =>
      Effect.gen(function* () {
        const sessionId = SessionId.parse(turn.threadId)
        yield* context.transcripts.settle(sessionId)
        yield* recordContext(deps, sessionId)
        yield* deps.sessions.onRunEnd(sessionId, run)
      }),
  }
}
