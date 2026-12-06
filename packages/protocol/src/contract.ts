import {asyncIteratorObject, oc, type Schema} from '@orpc/contract'
import {COMMON_ERROR_STATUS_MAP, type AsyncIteratorClass} from '@orpc/client'
import {z} from 'zod'
import {type ChatEvent, RunLifecycleSchema} from '@conciv/types/chat-event-types'
import {
  ChatCommandsSchema,
  ChatContentPartSchema,
  ChatHarnessesSchema,
  ChatHistorySchema,
  ChatModelsSchema,
  HubAgentsSchema,
  ChatToolsSchema,
  HarnessListCursorSchema,
  HarnessSessionId,
  NativeSessionRefSchema,
  PermissionDecisionSchema,
  PermissionRuleSchema,
  ReasoningEffortSchema,
  SessionId,
} from '@conciv/types/chat-types'
import {UiAnswerValueSchema} from '@conciv/types/ui-types'
import {TtyServerControlSchema} from '@conciv/types/terminal-types'
import {INIT_HARNESS_IDS} from '@conciv/types/harness-types'
import {engineContractErrors, errorStatuses} from './errors.js'
import {DraftRowSchema, MarkerRowSchema, SessionHitSchema, SessionMetaSchema} from './rows.js'
import {
  BrowserTabOpen,
  BrowserTabList,
  BrowserTabsChange,
  WidgetHistoryRead,
  WidgetHistoryValue,
  WidgetHistoryWrite,
  WidgetHistoryWriteOutcome,
} from './schema/browser-tab.js'
import {Schema as EffectSchema} from 'effect'
import * as Job from './schema/job.js'
import {credentialContract, integrationContract} from './integration-contract.js'
import {
  LogEvent,
  LogLevels,
  LogsAttributesInput,
  LogsAttributesOutput,
  LogsCleanupOutput,
  LogsQueryInput,
  LogsQueryOutput,
  LogsTailInput,
  LogsWriteInput,
  SetLogLevelInput,
} from './schema/logs.js'
import {RunsListInput, RunsListOutput} from './schema/runs.js'
import {engineErrorEntries} from '@conciv/errors'

export {
  EventLevel,
  LogBucket,
  LogData,
  LogEvent,
  LogField,
  LogLevels,
  LogLevelScope,
  LogOrder,
  LogsAttributesInput,
  LogsAttributesOutput,
  LogsCleanupOutput,
  LogSource,
  LogsQueryInput,
  LogsQueryOutput,
  LogWhere,
  ROW_ORDER,
  isRowField,
} from './schema/logs.js'
export type {
  ClientLogEvent,
  LogGroup,
  LogsAttributes,
  LogsQuery,
  LogsTailInput,
  LogsWriteInput,
  RowField,
  SetLogLevelInput,
} from './schema/logs.js'
export {RunsListInput, RunsListOutput} from './schema/runs.js'

const StreamChunkSchema = z.custom<ChatEvent>((value) => typeof value === 'object' && value !== null)

interface ChatEventStream extends Schema<
  AsyncIteratorObject<ChatEvent, unknown, void>,
  AsyncIteratorClass<ChatEvent, unknown, void>
> {}
const ChatEventStreamSchema: ChatEventStream = asyncIteratorObject(StreamChunkSchema)

const SessionIdInput = z.object({sessionId: SessionId})

const JobId = z.string().min(1).max(256)

const JobListInput = SessionIdInput.extend({toolCallIds: z.array(z.string().min(1).max(256)).max(256).optional()})

const JobWaitInput = z.object({ids: z.array(JobId).min(1).max(256), waitMs: z.number().int().min(0).max(30_000)})

const JobList = EffectSchema.toStandardSchemaV1(EffectSchema.Struct({data: EffectSchema.Array(Job.Info)}))

const JobWaited = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      status: z.enum(['running', 'completed', 'error', 'cancelled']),
      output: z.string().optional(),
      error: z.string().optional(),
    }),
  ),
})
const RunIdSchema = z.string().min(1)
const ChatSendInput = SessionIdInput.extend({
  runId: RunIdSchema,
  messages: z.array(z.looseObject({id: z.string().min(1), role: z.string()})),
})
const ChatJoinInput = z.object({runId: RunIdSchema, lastEventId: z.string().min(1).optional()})
const SessionListInput = z.object({
  includeHidden: z.boolean().optional(),
  cursor: HarnessListCursorSchema.nullish(),
  limit: z.number().int().min(1).max(100).default(30),
})
const SessionSearchInput = SessionListInput.extend({
  term: z.string().trim().min(1).max(200),
  everywhere: z.boolean().default(false).catch(false),
})
const SessionPageSchema = z.object({sessions: z.array(SessionMetaSchema), next: HarnessListCursorSchema.nullable()})
const SessionSearchPageSchema = z.object({
  sessions: z.array(SessionHitSchema),
  next: HarnessListCursorSchema.nullable(),
})

const SessionPreviewPage = z.object({
  before: z.string().min(1).nullable(),
  limit: z.number().int().min(1).max(100),
})
const SessionPreviewInput = z.union([
  SessionPreviewPage.extend({
    harness: z.string().min(1),
    nativeId: HarnessSessionId,
    cwd: z.string().min(1).optional(),
  }),
  SessionPreviewPage.extend({sessionId: SessionId}),
])
const SessionPreviewSchema = z.object({messages: ChatHistorySchema, earlier: z.string().min(1).nullable()})

const SessionsChangeSchema = z.object({version: z.number().int().nonnegative()})

export type SessionsChange = z.infer<typeof SessionsChangeSchema>

const SettingsScopeSchema = z.enum(['global', 'project'])

export type SettingsScope = z.infer<typeof SettingsScopeSchema>

export const SettingsNamespaceSchema = z
  .string()
  .min(1)
  .max(200)
  .refine((namespace) => !namespace.includes('\0'), 'a settings namespace cannot contain a NUL character')
  .refine(
    (namespace) => !/[/\\:?]/.test(namespace),
    'a settings namespace is one file name inside the settings folder, without / \\ : or ?',
  )

const SettingsSnapshotSchema = z.object({
  generation: z.string().min(1),
  version: z.number().int().nonnegative(),
  value: z.record(z.string(), z.unknown()),
})

export type SettingsSnapshot = z.infer<typeof SettingsSnapshotSchema>

const SettingsInput = z.object({scope: SettingsScopeSchema, namespace: SettingsNamespaceSchema})
const SettingsKeyInput = SettingsInput.extend({key: z.string().max(512)})
const ChatPendingInterruptSchema = z.object({
  id: z.string(),
  reason: z.string(),
  message: z.string().optional(),
  toolCallId: z.string().optional(),
})
const ChatPendingApprovalSchema = z.object({
  approvalId: z.string(),
  toolCallId: z.string(),
  toolName: z.string(),
  input: z.unknown(),
  runId: z.string().nullable(),
  permission: z.object({always: z.boolean()}).optional(),
})
export type ChatPendingApproval = z.infer<typeof ChatPendingApprovalSchema>
const ChatHistoryWindowSchema = z.object({
  limit: z.number().int().positive().optional(),
  before: z.string().min(1).optional(),
})
export type ChatHistoryWindow = z.infer<typeof ChatHistoryWindowSchema>
const ChatHistoryPageSchema = z.discriminatedUnion('truncated', [
  z.object({truncated: z.literal(false)}),
  z.object({truncated: z.literal(true), cursor: z.string()}),
])
export const ChatHydrationSchema = z.object({
  messages: ChatHistorySchema,
  messageHarness: z.record(z.string(), z.string()),
  activeRun: z.object({runId: z.string()}).nullable(),
  lastRun: RunLifecycleSchema.nullable(),
  pendingApprovals: z.array(ChatPendingApprovalSchema),
  interrupts: z.object({runId: z.string(), pending: z.array(ChatPendingInterruptSchema)}).nullable(),
  page: ChatHistoryPageSchema.optional(),
})
export type ChatHydration = z.infer<typeof ChatHydrationSchema>
const Ok = z.object({ok: z.literal(true)})

export const ENGINE_ERROR_STATUS: Readonly<Record<string, number>> = {
  ...COMMON_ERROR_STATUS_MAP,
  ...errorStatuses(engineErrorEntries),
}

const HubHarnessInput = z.object({harness: z.enum(INIT_HARNESS_IDS)})
const HubOutcome = z
  .object({ok: z.literal(true), note: z.string().optional()})
  .or(z.object({ok: z.literal(false), message: z.string()}))

export const ToolCommandSignatureSchema = z.object({
  name: z.string(),
  path: z.array(z.string()),
  binding: z.enum(['server', 'client']),
  summary: z.string(),
  category: z.string().optional(),
  hint: z.string().optional(),
  positional: z.string().optional(),
  mutating: z.boolean(),
  reachable: z.boolean(),
  approval: z.literal('ask').optional(),
  inputSchema: z.unknown(),
  outputSchema: z.unknown(),
  errors: z.array(z.object({code: z.string(), message: z.string()})).default([]),
})

export type ToolCommandSignature = z.infer<typeof ToolCommandSignatureSchema>

export const EngineStalenessSchema = z.object({
  stale: z.boolean(),
  changed: z.array(z.string()),
  tracked: z.array(z.string()),
  bootedAt: z.number(),
  fingerprint: z.string(),
})

export type EngineStaleness = z.infer<typeof EngineStalenessSchema>

export const ProjectSchema = z.object({
  name: z.string().nullable(),
  root: z.string(),
  branch: z.string().nullable(),
  instructions: z.string().nullable().describe("the project's system prompt text, null when it has none"),
})

export type Project = z.infer<typeof ProjectSchema>

export const LOGIN_CODE_PATTERN = /^\d{6}$/

export const ExchangeRefusalSchema = z.enum(['mismatch', 'expired'])

export type ExchangeRefusal = z.infer<typeof ExchangeRefusalSchema>

export const ExchangeResultSchema = z.union([
  z.object({token: z.string().min(1)}),
  z.object({refused: ExchangeRefusalSchema}),
])

export type ExchangeResult = z.infer<typeof ExchangeResultSchema>

export const ENGINE_TOKEN_MAX_LENGTH = 512

export const SOCKET_TRUST_FRAME = 'conciv:trust'

export const SocketTrustFrameSchema = z.object({
  type: z.literal(SOCKET_TRUST_FRAME),
  token: z.string().max(ENGINE_TOKEN_MAX_LENGTH),
})

const CodeSessionInput = z.object({sessionId: SessionId.optional()})

const CodeDelivery = {
  logs: z.array(z.string()),
  files: z.array(ChatContentPartSchema).optional(),
  calls: z.array(z.string()).describe('the tool call ids of the capability calls this run made'),
}

export const CodeExecuteResultSchema = z.discriminatedUnion('ok', [
  z.object({ok: z.literal(true), result: z.unknown(), ...CodeDelivery}),
  z.object({
    ok: z.literal(false),
    error: z.object({message: z.string(), name: z.string().optional(), code: z.string().optional()}),
    ...CodeDelivery,
  }),
])

export type CodeExecuteResult = z.infer<typeof CodeExecuteResultSchema>

export const CodeDiscoverResultSchema = z.object({tools: z.unknown()})

export type CodeDiscoverResult = z.infer<typeof CodeDiscoverResultSchema>

export const CodeDescriptionsSchema = z.object({execute: z.string(), discover: z.string().nullable()})

export type CodeDescriptions = z.infer<typeof CodeDescriptionsSchema>

const LocationPublicRefSchema = z.object({directory: z.string()})

function locationResponse<Data extends z.ZodType>(data: Data) {
  return z.object({location: LocationPublicRefSchema, data})
}

export const EventEnvelopeSchema = z.object({
  id: z.string(),
  type: z.string(),
  created: z.number().optional(),
  durable: z.object({aggregateID: z.string(), seq: z.number(), version: z.number()}).optional(),
  data: z.record(z.string(), z.unknown()),
  location: LocationPublicRefSchema.optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
})

const PluginIdSchema = z.string().min(1).max(256)

const PluginSourceSchema = z.discriminatedUnion('type', [
  z.object({type: z.literal('builtin')}),
  z.object({
    type: z.literal('package'),
    target: z.string(),
    version: z.string().optional(),
    outdated: z.literal(true).optional(),
    updating: z.literal(true).optional(),
  }),
  z.object({type: z.literal('local'), path: z.string()}),
  z.object({type: z.literal('sdk')}),
])

const PluginFeaturesSchema = z.object({
  server: z.literal(true).optional(),
  rpc: z.literal(true).optional(),
  experimental: z.literal(true).optional(),
})

const PluginStateSchema = z.discriminatedUnion('status', [
  z.object({status: z.literal('active')}),
  z.object({status: z.literal('failed'), error: z.string(), ref: z.string().optional()}),
])

const PluginInfoSchema = z.object({
  id: z.string().optional(),
  source: PluginSourceSchema,
  features: PluginFeaturesSchema,
  state: PluginStateSchema,
  options: z.record(z.string(), z.unknown()).optional(),
})

const SkillInfoSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  autoinvoke: z.boolean().optional(),
  path: z.string(),
  content: z.string(),
})

const FileSystemEntrySchema = z.object({path: z.string(), type: z.enum(['file', 'directory'])})

const FileSystemFindInputSchema = z.object({
  query: z.string(),
  type: z.enum(['file', 'directory']).optional(),
  limit: z.number().int().positive().optional(),
})

const AgentInfoSchema = z.object({
  id: z.string(),
  name: z.string(),
  model: z.object({id: z.string(), providerId: z.string(), variant: z.string().optional()}).optional(),
  request: z.object({
    settings: z.record(z.string(), z.unknown()),
    headers: z.record(z.string(), z.string()),
    body: z.record(z.string(), z.unknown()),
  }),
  system: z.string().optional(),
  description: z.string().optional(),
  mode: z.enum(['subagent', 'primary', 'all']),
  hidden: z.boolean(),
  color: z.string().optional(),
  steps: z.number().int().positive().optional(),
  permissions: z.array(PermissionRuleSchema).readonly(),
})

const PluginChunkFileSchema = z
  .string()
  .max(256)
  .regex(/^[\w.-]+\.cjs$/)

const PluginChunkSchema = z.object({file: PluginChunkFileSchema, code: z.string()})

export const PluginExperimentalBundleSchema = z.object({
  file: z
    .string()
    .min(1)
    .max(256)
    .regex(/^[^/\\]+\.c?js$/),
  code: z.string(),
  revision: z.string().min(1).max(256),
  options: z.record(z.string(), z.json()),
  chunks: z.array(PluginChunkSchema),
})

export const PluginExperimentalChunksSchema = z.object({
  revision: z.string().min(1).max(256),
  chunks: z.array(PluginChunkSchema).min(1),
})

const PtyIdSchema = z.string().regex(/^pty_[0-9A-Za-z]{26}$/)
const PtySizeSchema = z.object({cols: z.number().int().min(2).max(500), rows: z.number().int().min(2).max(500)})
const PersistentPtyInfoSchema = z.object({
  id: PtyIdSchema,
  sessionId: SessionId,
  size: PtySizeSchema,
  busy: z.boolean(),
})
const PtyIdInput = z.object({ptyId: PtyIdSchema})
const PtyCursorSchema = z.number().int().nonnegative()
const PtyOutputItemSchema = z.union([
  z.object({type: z.literal('output'), data: z.string()}),
  z.object({type: z.literal('meta'), cursor: PtyCursorSchema}),
  TtyServerControlSchema,
])
const PTY_WRITE_MAX = 1024 * 1024

export const contract = {
  auth: {
    trust: oc
      .input(z.object({token: z.string().max(ENGINE_TOKEN_MAX_LENGTH)}))
      .output(z.object({trusted: z.boolean()})),
    exchange: oc.input(z.object({code: z.string().regex(LOGIN_CODE_PATTERN)})).output(ExchangeResultSchema),
    requestCode: oc.input(z.object({reissue: z.boolean().optional()})).output(z.object({expiresAt: z.number()})),
    issueCode: oc
      .errors(engineContractErrors('FORBIDDEN'))
      .output(z.object({code: z.string().regex(LOGIN_CODE_PATTERN), expiresAt: z.number()})),
  },
  sessions: {
    list: oc
      .input(SessionListInput.nullish().transform((input) => SessionListInput.parse(input ?? {})))
      .output(SessionPageSchema),
    search: oc.input(SessionSearchInput).output(SessionSearchPageSchema),
    changes: oc.output(asyncIteratorObject(SessionsChangeSchema)),
    get: oc
      .errors(engineContractErrors('NOT_FOUND', 'APPROVAL_DENIED'))
      .input(SessionIdInput)
      .output(SessionMetaSchema),
    preview: oc.errors(engineContractErrors('NOT_FOUND')).input(SessionPreviewInput).output(SessionPreviewSchema),
    create: oc.output(SessionIdInput.extend({session: SessionMetaSchema})),
    resolve: oc
      .errors(engineContractErrors('NOT_FOUND'))
      .input(z.object({id: z.string().optional()}))
      .output(SessionIdInput),
    open: oc.errors(engineContractErrors('NOT_FOUND')).input(NativeSessionRefSchema).output(SessionIdInput),
    restore: oc.errors(engineContractErrors('APPROVAL_DENIED')).input(SessionIdInput).output(SessionIdInput),
    rename: oc
      .errors(engineContractErrors('NOT_FOUND', 'APPROVAL_DENIED'))
      .input(SessionIdInput.extend({title: z.string().min(1).max(120)}))
      .output(z.object({title: z.string()})),
    delete: oc.errors(engineContractErrors('APPROVAL_DENIED')).input(SessionIdInput).output(Ok),
    model: oc
      .errors(engineContractErrors('NOT_FOUND', 'APPROVAL_DENIED', 'UNKNOWN_MODEL'))
      .input(SessionIdInput.extend({model: z.string()}))
      .output(z.object({model: z.string()})),
    effort: oc
      .errors(engineContractErrors('NOT_FOUND', 'APPROVAL_DENIED', 'UNSUPPORTED_EFFORT'))
      .input(SessionIdInput.extend({effort: ReasoningEffortSchema.nullable()}))
      .output(z.object({effort: ReasoningEffortSchema.nullable()})),
    compact: oc.errors(engineContractErrors('NOT_FOUND', 'APPROVAL_DENIED')).input(SessionIdInput).output(Ok),
    switchHarness: oc
      .errors(
        engineContractErrors('NOT_FOUND', 'APPROVAL_DENIED', 'UNKNOWN_HARNESS', 'UNKNOWN_MODEL', 'SESSION_RUNNING'),
      )
      .input(SessionIdInput.extend({harnessId: z.string().min(1), model: z.string().min(1).optional()}))
      .output(z.object({harnessId: z.string()})),
  },
  tabs: {
    open: oc
      .errors(engineContractErrors('NOT_FOUND', 'UNAVAILABLE'))
      .input(BrowserTabOpen)
      .output(z.enum(['closed', 'replaced'])),
    state: oc.errors(engineContractErrors('UNAVAILABLE')).input(BrowserTabOpen).output(Ok),
    list: oc.input(SessionIdInput).output(BrowserTabList),
    sessions: oc.output(z.array(SessionId)),
    changes: oc.output(asyncIteratorObject(BrowserTabsChange)),
  },
  history: {
    read: oc.input(WidgetHistoryRead).output(z.object({value: WidgetHistoryValue, created: z.boolean()})),
    write: oc.input(WidgetHistoryWrite).output(WidgetHistoryWriteOutcome),
  },
  jobs: {
    list: oc.input(JobListInput).output(JobList),
    wait: oc.input(JobWaitInput).output(JobWaited),
  },
  settings: {
    all: oc.input(SettingsInput).output(SettingsSnapshotSchema),
    set: oc.input(SettingsKeyInput.extend({value: z.unknown()})).output(SettingsSnapshotSchema),
    delete: oc.input(SettingsKeyInput).output(SettingsSnapshotSchema),
    changes: oc.input(SettingsInput).output(asyncIteratorObject(SettingsSnapshotSchema)),
  },
  drafts: {
    get: oc.errors(engineContractErrors('APPROVAL_DENIED')).input(SessionIdInput).output(DraftRowSchema.nullable()),
    set: oc.errors(engineContractErrors('APPROVAL_DENIED')).input(DraftRowSchema).output(Ok),
  },
  markers: {
    list: oc.errors(engineContractErrors('APPROVAL_DENIED')).input(SessionIdInput).output(z.array(MarkerRowSchema)),
  },
  chat: {
    events: oc.errors(engineContractErrors('APPROVAL_DENIED')).input(SessionIdInput).output(ChatEventStreamSchema),
    send: oc.errors(engineContractErrors('APPROVAL_DENIED')).input(ChatSendInput).output(ChatEventStreamSchema),
    join: oc.errors(engineContractErrors('APPROVAL_DENIED')).input(ChatJoinInput).output(ChatEventStreamSchema),
    hydrate: oc
      .errors(engineContractErrors('APPROVAL_DENIED'))
      .input(SessionIdInput.extend(ChatHistoryWindowSchema.shape))
      .output(ChatHydrationSchema),
    stop: oc
      .errors(engineContractErrors('APPROVAL_DENIED'))
      .input(SessionIdInput.extend({runIds: z.array(z.string().min(1))}))
      .output(Ok),
    permissionDecision: oc
      .errors(engineContractErrors('APPROVAL_DENIED', 'UNKNOWN_REQUEST'))
      .input(PermissionDecisionSchema)
      .output(Ok),
    uiReply: oc
      .errors(engineContractErrors('APPROVAL_DENIED', 'UNKNOWN_REQUEST'))
      .input(SessionIdInput.extend({toolCallId: z.string(), value: UiAnswerValueSchema}))
      .output(Ok),
  },
  registry: {
    catalog: oc.output(z.array(ToolCommandSignatureSchema)),
    invoke: oc
      .errors(engineContractErrors('UNKNOWN_TOOL', 'INVALID_ARGS', 'HANDLER_ERROR', 'APPROVAL_DENIED'))
      .input(
        z.object({
          name: z.string().min(1),
          input: z.record(z.string(), z.unknown()),
          agentSession: SessionId.optional(),
        }),
      )
      .output(z.unknown()),
  },
  code: {
    describe: oc.errors(engineContractErrors('NO_CODE_MODE', 'APPROVAL_DENIED')).output(CodeDescriptionsSchema),
    execute: oc
      .errors(engineContractErrors('NO_CODE_MODE', 'APPROVAL_DENIED'))
      .input(CodeSessionInput.extend({typescriptCode: z.string()}))
      .output(CodeExecuteResultSchema),
    discover: oc
      .errors(engineContractErrors('NO_CODE_MODE', 'APPROVAL_DENIED'))
      .input(CodeSessionInput.extend({toolNames: z.array(z.string())}))
      .output(CodeDiscoverResultSchema),
  },
  meta: {
    models: oc.errors(engineContractErrors('APPROVAL_DENIED')).input(SessionIdInput).output(ChatModelsSchema),
    harnesses: oc.output(asyncIteratorObject(ChatHarnessesSchema)),
    commands: oc.errors(engineContractErrors('APPROVAL_DENIED')).input(SessionIdInput).output(ChatCommandsSchema),
    tools: oc.input(SessionIdInput).output(ChatToolsSchema),
    engine: oc.output(EngineStalenessSchema),
    project: oc.output(ProjectSchema),
    hubAgents: oc.output(asyncIteratorObject(HubAgentsSchema)),
    connectHub: oc.errors(engineContractErrors('APPROVAL_DENIED')).input(HubHarnessInput).output(HubOutcome),
    disconnectHub: oc.errors(engineContractErrors('APPROVAL_DENIED')).input(HubHarnessInput).output(HubOutcome),
  },
  skill: {
    list: oc.errors(engineContractErrors('APPROVAL_DENIED')).output(locationResponse(z.array(SkillInfoSchema))),
  },
  agent: {
    list: oc.errors(engineContractErrors('APPROVAL_DENIED')).output(locationResponse(z.array(AgentInfoSchema))),
  },
  fs: {
    find: oc
      .errors(engineContractErrors('APPROVAL_DENIED'))
      .input(FileSystemFindInputSchema)
      .output(locationResponse(z.array(FileSystemEntrySchema))),
  },
  plugin: {
    invoke: oc
      .errors(engineContractErrors('PLUGIN_RPC', 'PLUGIN_RPC_INTERNAL', 'APPROVAL_DENIED'))
      .input(z.object({rpcId: z.string().min(1), method: z.string().min(1), input: z.unknown().optional()}))
      .output(z.unknown()),
    list: oc.errors(engineContractErrors('APPROVAL_DENIED')).output(locationResponse(z.array(PluginInfoSchema))),
    experimental: oc
      .errors(engineContractErrors('PLUGIN_NOT_FOUND', 'PLUGIN_CHUNK_NOT_FOUND', 'APPROVAL_DENIED'))
      .input(z.object({id: PluginIdSchema}))
      .output(locationResponse(PluginExperimentalBundleSchema)),
    experimentalChunk: oc
      .errors(engineContractErrors('PLUGIN_NOT_FOUND', 'PLUGIN_CHUNK_NOT_FOUND', 'APPROVAL_DENIED'))
      .input(z.object({id: PluginIdSchema, file: PluginChunkFileSchema}))
      .output(locationResponse(PluginExperimentalChunksSchema)),
  },
  credential: credentialContract,
  integration: integrationContract,
  experimental: {
    persistentPty: {
      create: oc
        .errors(engineContractErrors('NO_TTY', 'APPROVAL_DENIED'))
        .input(z.object({sessionId: SessionId, size: PtySizeSchema.optional(), model: z.string().min(1).optional()}))
        .output(PersistentPtyInfoSchema),
      remove: oc
        .errors(engineContractErrors('PTY_NOT_FOUND', 'BUSY', 'APPROVAL_DENIED'))
        .input(PtyIdInput)
        .output(Ok),
      output: oc
        .errors(engineContractErrors('PTY_NOT_FOUND', 'SLOW_CONSUMER', 'APPROVAL_DENIED'))
        .input(PtyIdInput.extend({cursor: PtyCursorSchema.optional()}))
        .output(asyncIteratorObject(PtyOutputItemSchema)),
      write: oc
        .errors(engineContractErrors('PTY_NOT_FOUND', 'APPROVAL_DENIED'))
        .input(PtyIdInput.extend({data: z.string().min(1).max(PTY_WRITE_MAX)}))
        .output(Ok),
      resize: oc
        .errors(engineContractErrors('PTY_NOT_FOUND', 'APPROVAL_DENIED'))
        .input(PtyIdInput.extend(PtySizeSchema.shape))
        .output(Ok),
      inject: oc
        .errors(engineContractErrors('PTY_NOT_FOUND', 'APPROVAL_DENIED'))
        .input(PtyIdInput.extend({text: z.string().min(1).max(4096)}))
        .output(Ok),
    },
  },
  logs: {
    level: oc.output(asyncIteratorObject(LogLevels)),
    setLevel: oc.input(SetLogLevelInput).output(LogLevels),
    write: oc.input(LogsWriteInput).output(Ok),
    query: oc
      .errors(engineContractErrors('LOGS_WHERE', 'LOGS_TOO_BROAD'))
      .input(LogsQueryInput)
      .output(LogsQueryOutput),
    attributes: oc
      .errors(engineContractErrors('LOGS_WHERE', 'LOGS_TOO_BROAD'))
      .input(LogsAttributesInput)
      .output(LogsAttributesOutput),
    tail: oc.input(LogsTailInput).output(asyncIteratorObject(LogEvent)),
    cleanup: oc.output(LogsCleanupOutput),
  },
  runs: {
    list: oc.input(RunsListInput).output(RunsListOutput),
  },
  event: {
    subscribe: oc
      .errors(engineContractErrors('APPROVAL_DENIED'))
      .input(z.object({types: z.array(z.string().min(1)).optional()}).optional())
      .output(asyncIteratorObject(EventEnvelopeSchema)),
  },
}
