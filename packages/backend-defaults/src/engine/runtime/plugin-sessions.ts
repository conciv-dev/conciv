import {resolveHarnessModels} from '@conciv/harness'
import type {UnitRuntime} from '@internal/log/server'
import * as Identifier from '@conciv/protocol/schema/identifier'
import {Effect, Layer} from 'effect'
import {clamp} from 'es-toolkit'
import type {HarnessAdapter} from '@conciv/harness'
import {
  HarnessListCursorSchema,
  ReasoningEffortSchema,
  SessionRecordSchema,
  type ReasoningEffort,
  type SessionRecord,
} from '@conciv/types/chat-types'
import {Agent, type Bus, type KV, Session} from '@conciv/backend-app-api'
import type * as Job from '@conciv/backend-app-api/core/job'
import {causeFrom, engineErrors, sessionErrors} from '@conciv/errors'
import {RunsListInput} from '@conciv/protocol'
import {z} from 'zod'
import {EvlogError} from 'evlog'
import {listRuns} from '../../stores.js'
import {SessionInbox, SessionSynthetic} from '../../index.js'
import * as Model from '@conciv/protocol/schema/model'
import {AbsolutePath} from '@conciv/protocol/schema'
import {SessionId} from '@conciv/protocol/schema/session-id'
import type {ChatContext} from '../api/rpc/mount.js'
import {listedSessionPage, searchedSessionPage, switchSessionChoice} from '../api/rpc/sessions.js'
import {createChatSession, deleteSession, renameSession} from '../sessions/session-actions.js'
import type {createSessionSearch} from '../sessions/session-search.js'
import {rowById, setMetadata, setPermissions} from '../sessions/session-rows.js'
import type {CoreRuntime} from './scope-types.js'

type SessionKeyDeps = {
  chat: ChatContext
  runtime: Pick<CoreRuntime, 'forSession'>
  search: Pick<ReturnType<typeof createSessionSearch>, 'retitle' | 'pages' | 'listed'>
  pluginHost: UnitRuntime<Bus.Interface | KV.Interface | Job.Interface>
}

type SessionInfo = Effect.Success<ReturnType<Session.Interface['get']>>
type GetOptions = Parameters<Session.Interface['get']>[1]
type ModelRef = Parameters<Session.Interface['switchModel']>[0]['model']
type CreateInput = Parameters<Session.Interface['create']>[0]
type ModelChoice = {model: string; effort: ReasoningEffort | null}
type Compaction = Effect.Success<ReturnType<Session.Interface['compact']>>

const DEFAULT_PAGE_SIZE = 30
const MAX_PAGE_SIZE = 100

export function parseInput<Output>(schema: z.ZodType<Output>, input: unknown): Effect.Effect<Output, EvlogError> {
  const parsed = schema.safeParse(input)
  if (parsed.success) return Effect.succeed(parsed.data)
  return Effect.fail(engineErrors.BAD_REQUEST({message: z.prettifyError(parsed.error)}))
}

const given = <Value>(value: Value | null | undefined): Value | undefined => value ?? undefined

const NO_USAGE = {
  totalCostUsd: 0,
  inputTokens: 0,
  outputTokens: 0,
  reasoningTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
}

function sessionModel(chat: ChatContext, row: SessionRecord): ModelRef | undefined {
  if (row.model === null) return undefined
  return {
    id: Model.Id.make(row.model),
    providerId: Model.Ref.fields.providerId.make(
      (chat.harnesses.find((adapter) => adapter.id === row.harnessKind) ?? chat.defaultHarness).id,
    ),
    variant: row.effort === null ? undefined : Model.VariantId.make(row.effort),
  }
}

function sessionInfo(chat: ChatContext, row: SessionRecord): SessionInfo {
  const usage = {...NO_USAGE, ...row.usage}
  return {
    id: row.id,
    projectId: undefined,
    agent: Agent.defaultId,
    model: sessionModel(chat, row),
    cost: usage.totalCostUsd,
    tokens: {
      input: usage.inputTokens,
      output: usage.outputTokens,
      reasoning: usage.reasoningTokens,
      cache: {read: usage.cacheReadTokens, write: usage.cacheWriteTokens},
    },
    time: {
      created: row.createdAt,
      updated: row.updatedAt,
      ...(row.deletedAt === null ? {} : {deleted: row.deletedAt}),
    },
    title: row.title ?? undefined,
    metadata: row.metadata ?? undefined,
    permissions: row.permissions ?? undefined,
    location: {directory: AbsolutePath.make(row.cwd)},
  }
}

function modelChoice(harness: HarnessAdapter, ref: ModelRef, signal: AbortSignal) {
  return resolveHarnessModels(harness, {signal}).pipe(
    Effect.map((models): ModelChoice | null => {
      if (ref.providerId !== harness.id) return null
      const listed = models.find((candidate) => candidate.id === ref.id && candidate.disabled !== true)
      if (listed === undefined) return null
      if (ref.variant === undefined) return {model: listed.id, effort: null}
      const effort = ReasoningEffortSchema.safeParse(ref.variant)
      if (!effort.success || listed.efforts?.includes(effort.data) !== true) return null
      return {model: listed.id, effort: effort.data}
    }),
  )
}

function applyModelChoice(chat: ChatContext, sessionId: SessionId, choice: ModelChoice) {
  const picked = choice.effort === null ? {sessionId, model: choice.model} : {sessionId, ...choice}
  return Effect.uninterruptible(switchSessionChoice(chat, picked)).pipe(Effect.map((outcome) => outcome === 'switched'))
}

const createdModel = Effect.fn('core.sessions.chooseCreatedModel')(function* (
  chat: ChatContext,
  input: CreateInput,
  sessionId: SessionId,
) {
  yield* Effect.annotateCurrentSpan({sessionId})
  const agent = given(input.agent) ?? Agent.defaultId
  if (agent !== Agent.defaultId) {
    return yield* Effect.fail(sessionErrors.AGENT_NOT_FOUND({agent, internal: {sessionId}}))
  }
  const model = given(input.model)
  if (model === undefined) return null
  const choice = yield* modelChoice(chat.defaultHarness, model, chat.signal)
  if (choice === null) return yield* Effect.fail(sessionErrors.NOT_FOUND({sessionId, internal: {sessionId}}))
  return choice
})

const describeCreated = Effect.fn('core.sessions.describeCreated')(function* (
  renaming: Parameters<typeof renameSession>[0],
  sessionId: SessionId,
  input: CreateInput,
) {
  const title = given(input.title)
  const metadata = given(input.metadata)
  const permissions = given(input.permissions)
  if (title !== undefined)
    yield* Effect.tryPromise({
      try: () => renameSession(renaming, sessionId, title),
      catch: (cause: unknown) =>
        EvlogError.isEvlogError(cause) && cause.code ? cause : engineErrors.SESSION_RENAME_FAILED(causeFrom(cause)),
    })
  if (metadata !== undefined) yield* setMetadata(renaming.store, sessionId, metadataSchema.parse(metadata))
  if (permissions !== undefined) yield* setPermissions(renaming.store, sessionId, permissionsSchema.parse(permissions))
})

const readCursor = (cursor: string) =>
  Effect.try({
    try: () => HarnessListCursorSchema.parse(JSON.parse(cursor)),
    catch: (cause) => sessionErrors.INVALID_LIST_CURSOR(causeFrom(cause)),
  })

const metadataSchema = SessionRecordSchema.shape.metadata.unwrap().unwrap()
const permissionsSchema = SessionRecordSchema.shape.permissions.unwrap().unwrap()

export function provideSessions(started: () => SessionKeyDeps) {
  const found = Effect.fn('core.sessions.find')(function* (sessionId: SessionId, options?: GetOptions) {
    yield* Effect.annotateCurrentSpan({sessionId})
    const row = yield* rowById(started().chat.rows, sessionId)
    if (row === null || (row.deletedAt !== null && options?.includeDeleted !== true))
      return yield* Effect.fail(sessionErrors.NOT_FOUND({sessionId, internal: {sessionId}}))
    return row
  })
  const get = Effect.fn('core.sessions.get')(function* (sessionId: SessionId, options?: GetOptions) {
    yield* Effect.annotateCurrentSpan({sessionId})
    return sessionInfo(started().chat, yield* found(sessionId, options))
  })
  return Layer.effect(
    Session.Service,
    Effect.gen(function* () {
      const inbox = yield* SessionInbox.Service
      const ids = yield* Identifier.Service
      const synthetic = SessionSynthetic.make({get: found}, inbox, ids, (sessionId) =>
        Effect.tryPromise({
          try: () => started().chat.plane.wake(sessionId),
          catch: (cause: unknown) =>
            EvlogError.isEvlogError(cause) && cause.code ? cause : engineErrors.SESSION_WAKE_FAILED(causeFrom(cause)),
        }),
      )
      return Session.Service.of({
        get,
        list: Effect.fn('core.sessions.list')(function* (input) {
          const {chat, search} = started()
          const cursor = input?.cursor === undefined ? null : yield* readCursor(input.cursor)
          const limit = clamp(Math.trunc(input?.limit ?? DEFAULT_PAGE_SIZE), 1, MAX_PAGE_SIZE)
          const term = input?.search?.trim() ?? ''
          const page = yield* term === ''
            ? listedSessionPage(chat, search, {cursor, limit})
            : searchedSessionPage(chat, search, {cursor, limit, term, everywhere: false})
          const rows = yield* Effect.forEach(page.sessions, (hit) => rowById(chat.rows, hit.id), {
            concurrency: 'unbounded',
          })
          return {
            data: rows.filter((row) => row !== null).map((row) => sessionInfo(chat, row)),
            cursor: page.next === null ? {} : {next: JSON.stringify(page.next)},
          }
        }),
        create: Effect.fn('core.sessions.create')(function* (input) {
          const {chat, search, pluginHost} = started()
          const supplied = input.id
          const recorded = supplied === undefined ? null : yield* rowById(chat.rows, supplied)
          if (recorded !== null && recorded.deletedAt === null) return sessionInfo(chat, recorded)
          if (recorded !== null)
            return yield* Effect.fail(
              sessionErrors.NOT_FOUND({sessionId: recorded.id, internal: {sessionId: recorded.id}}),
            )
          const sessionId = supplied ?? SessionId.create(ids)
          yield* Effect.annotateCurrentSpan({sessionId})
          const choice = yield* createdModel(chat, input, sessionId)
          yield* createChatSession(chat.rows, sessionId)
          yield* describeCreated({store: chat.rows, search, pluginHost}, sessionId, input)
          if (choice !== null && !(yield* applyModelChoice(chat, sessionId, choice))) {
            return yield* Effect.fail(sessionErrors.NOT_FOUND({sessionId, internal: {sessionId}}))
          }
          return yield* get(sessionId)
        }),
        remove: (sessionId) =>
          found(sessionId).pipe(
            Effect.andThen(() => {
              const {chat, runtime, pluginHost} = started()
              return Effect.tryPromise({
                try: () => deleteSession({store: chat.rows, plane: chat.plane, runtime, pluginHost}, sessionId),
                catch: (cause: unknown) =>
                  EvlogError.isEvlogError(cause) && cause.code
                    ? cause
                    : engineErrors.SESSION_DELETE_FAILED(causeFrom(cause)),
              })
            }),
          ),
        switchAgent: (input) =>
          found(input.sessionId).pipe(
            Effect.andThen(() =>
              input.agent === Agent.defaultId
                ? Effect.void
                : Effect.fail(
                    sessionErrors.AGENT_NOT_FOUND({
                      agent: input.agent,
                      internal: {sessionId: input.sessionId},
                    }),
                  ),
            ),
          ),
        switchModel: Effect.fn('core.sessions.switchModel')(function* (input) {
          yield* Effect.annotateCurrentSpan({sessionId: input.sessionId})
          const {chat} = started()
          yield* found(input.sessionId)
          const harness = yield* chat
            .harnessFor(input.sessionId)
            .pipe(
              Effect.mapError((cause) =>
                sessionErrors.HARNESS_READ_FAILED({sessionId: input.sessionId, ...causeFrom(cause)}),
              ),
            )
          const choice = yield* modelChoice(harness, input.model, chat.signal)
          if (choice === null || !(yield* applyModelChoice(chat, input.sessionId, choice))) {
            return yield* Effect.fail(
              sessionErrors.NOT_FOUND({sessionId: input.sessionId, internal: {sessionId: input.sessionId}}),
            )
          }
        }),
        rename: (input) =>
          found(input.sessionId).pipe(
            Effect.andThen(() => {
              const {chat, search, pluginHost} = started()
              return Effect.tryPromise({
                try: () => renameSession({store: chat.rows, search, pluginHost}, input.sessionId, input.title),
                catch: (cause: unknown) =>
                  EvlogError.isEvlogError(cause) && cause.code
                    ? cause
                    : engineErrors.SESSION_RENAME_FAILED(causeFrom(cause)),
              })
            }),
            Effect.flatMap((outcome) =>
              outcome === 'missing'
                ? Effect.fail(
                    sessionErrors.NOT_FOUND({sessionId: input.sessionId, internal: {sessionId: input.sessionId}}),
                  )
                : Effect.void,
            ),
          ),
        setMetadata: (input) =>
          found(input.sessionId).pipe(
            Effect.andThen(() =>
              setMetadata(started().chat.rows, input.sessionId, metadataSchema.parse(input.metadata)),
            ),
          ),
        setPermissions: (input) =>
          found(input.sessionId).pipe(
            Effect.andThen(() =>
              setPermissions(started().chat.rows, input.sessionId, permissionsSchema.parse(input.permissions)),
            ),
          ),
        compact: (input) =>
          found(input.sessionId).pipe(
            Effect.andThen(() => {
              const compaction: Compaction = {
                id: undefined,
                sessionId: input.sessionId,
                time: {created: Date.now()},
                type: 'compaction',
                payload: {},
                delivery: undefined,
              }
              return Effect.tryPromise({
                try: () => started().runtime.forSession(input.sessionId).run.compact(),
                catch: (cause: unknown) =>
                  EvlogError.isEvlogError(cause) && cause.code
                    ? cause
                    : engineErrors.COMPACTION_FAILED(causeFrom(cause)),
              }).pipe(Effect.as(compaction))
            }),
          ),
        synthetic,
        wait: (sessionId) =>
          found(sessionId).pipe(
            Effect.andThen(() =>
              Effect.tryPromise({
                try: () => started().chat.plane.settled(sessionId),
                catch: (cause: unknown) =>
                  EvlogError.isEvlogError(cause) && cause.code
                    ? cause
                    : engineErrors.SESSION_SETTLE_FAILED({step: 'wait for the session to settle', ...causeFrom(cause)}),
              }),
            ),
          ),
        interrupt: (sessionId) =>
          Effect.tryPromise({
            try: () => started().runtime.forSession(sessionId).run.stop(),
            catch: (cause: unknown) =>
              EvlogError.isEvlogError(cause) && cause.code
                ? cause
                : engineErrors.RUN_STOP_FAILED({step: 'interrupt the session', ...causeFrom(cause)}),
          }).pipe(Effect.map(({stopped}) => stopped)),
        runs: {
          list: (input) =>
            parseInput(RunsListInput, input).pipe(Effect.flatMap((parsed) => listRuns(started().chat.db, parsed))),
        },
      })
    }),
  )
}
