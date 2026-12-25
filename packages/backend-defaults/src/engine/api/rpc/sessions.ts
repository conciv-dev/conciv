import {platform} from 'node:os'
import {handlerGen} from '@orpc/effect'
import {Effect, Stream} from 'effect'
import {and, eq, isNull} from 'drizzle-orm'
import {uniqBy} from 'es-toolkit'
import type {ContractedRouter} from '@orpc/server'
import {type contract, type SessionHit} from '@conciv/protocol'
import {
  SessionId,
  type HarnessLoginStatus,
  type HarnessMenuEntry,
  type HarnessSessionId,
  type HarnessMeta,
  type ReasoningEffort,
  type SessionRecord,
} from '@conciv/types/chat-types'
import type {
  HarnessListCursor,
  HarnessListPage,
  TranscriptCursor,
  TranscriptPage,
  TranscriptTailOptions,
} from '@conciv/types/harness-types'
import {rpcHeader} from '@conciv/types/rpc-types'
import type {HarnessAdapter} from '@conciv/harness'
import {sessions} from '@conciv/backend-app-api/core/session/sql'
import {
  ensureRow,
  listSessionMetas,
  openNativeRow,
  buildSessionMeta,
  resolveRow,
  restoreRow,
  rowById,
  rowByNativeRef,
  switchRowHarness,
  type NativePage,
} from '../../sessions/session-rows.js'
import {createChatSession, deleteSession, renameSession} from '../../sessions/session-actions.js'
import {deletedSessionError} from '../../../turn.js'
import type {createSessionSearch} from '../../sessions/session-search.js'
import {os, type ChatContext, type EngineRpcContext, type RpcDeps} from './mount.js'
import {hubOrigin} from '../call-trace.js'

import {causeFrom, engineErrors, harnessErrors} from '@conciv/errors'
import {EvlogError} from 'evlog'
import {Log} from '@internal/log'

const loadNativePage = Effect.fn('Sessions.listNative')(function* (
  chat: ChatContext,
  harness: HarnessAdapter,
  page: HarnessListPage,
) {
  const history = harness.history
  if (!harness.capabilities.transcriptHistory || history === undefined) return null
  yield* Effect.annotateCurrentSpan({'conciv.harness.id': harness.id})
  return yield* Effect.tryPromise({
    try: () => history.list({cwd: chat.cwd}, page),
    catch: (cause) => engineErrors.SESSIONS_NOT_LISTED(causeFrom(cause)),
  }).pipe(
    Effect.map((listed) => ({harnessKind: harness.id, page: listed})),
    Effect.catch((cause) =>
      Log.error('[core] listing the native sessions failed, its sessions list from their rows', {
        harness: harness.id,
        cause,
      }).pipe(Effect.as(null)),
    ),
  )
})

const loadNativeMeta = Effect.fn('Sessions.readNativeMeta')(function* (chat: ChatContext, row: SessionRecord) {
  const nativeId = row.harnessSessionId
  const history = chat.harnesses.find((harness) => harness.id === row.harnessKind)?.history
  if (nativeId === null || history === undefined) return undefined
  yield* Effect.annotateCurrentSpan({'conciv.harness.id': row.harnessKind})
  const meta = yield* Effect.tryPromise({
    try: () => history.meta(chat.cwd, nativeId),
    catch: (cause: unknown) =>
      EvlogError.isEvlogError(cause) && cause.code
        ? cause
        : engineErrors.TRANSCRIPT_READ_FAILED({step: 'read native session metadata', ...causeFrom(cause)}),
  }).pipe(
    Effect.catch((cause) =>
      Log.error('Reading a native session failed, using its stored metadata', {
        harness: row.harnessKind,
        nativeId,
        cause,
      }).pipe(Effect.as(undefined)),
    ),
  )
  return meta ?? undefined
})

function nullWhenFirstPageEmpty(page: TranscriptPage, before: TranscriptCursor | null): TranscriptPage | null {
  return page.messages.length === 0 && page.earlier === null && before === null ? null : page
}

const loadTranscriptTail = Effect.fn('Sessions.readTranscriptTail')(function* (
  chat: ChatContext,
  input: {harnessKind: string; nativeId: HarnessSessionId; cwd: string; options: TranscriptTailOptions},
) {
  const {harnessKind, nativeId, cwd, options} = input
  const history = chat.harnesses.find((harness) => harness.id === harnessKind)?.history
  if (history === undefined)
    return yield* loadSavedPage(chat, {row: yield* rowByNativeRef(chat.rows, {harnessKind, cwd, nativeId}), options})
  if (
    history.withinProject &&
    !(yield* Effect.tryPromise({
      try: history.withinProject.bind(history, cwd, nativeId),
      catch: (cause: unknown) =>
        EvlogError.isEvlogError(cause) && cause.code ? cause : engineErrors.TRANSCRIPT_PROJECT_FAILED(causeFrom(cause)),
    }))
  )
    return null
  yield* Effect.annotateCurrentSpan({'conciv.harness.id': harnessKind})
  return yield* Effect.tryPromise({
    try: (signal) =>
      history.tail(cwd, nativeId, {
        ...options,
        signal: options.signal ? AbortSignal.any([options.signal, signal]) : signal,
      }),
    catch: (cause: unknown) =>
      EvlogError.isEvlogError(cause) && cause.code
        ? cause
        : engineErrors.TRANSCRIPT_READ_FAILED({step: 'load the native transcript', ...causeFrom(cause)}),
  }).pipe(
    Effect.map((page) => nullWhenFirstPageEmpty(page, options.before)),
    Effect.catch((cause) =>
      options.signal?.aborted
        ? Effect.fail(cause)
        : Log.error('Previewing a native session failed', {harness: harnessKind, nativeId, cause}).pipe(
            Effect.as(null),
          ),
    ),
  )
})

const loadSavedPage = Effect.fn('core.sessions.loadSavedPage')(function* (
  chat: ChatContext,
  {row, options}: {row: SessionRecord | null; options: TranscriptTailOptions},
) {
  if (row === null) return null
  const {messages, page} = yield* Effect.tryPromise({
    try: () =>
      chat.plane.hydrate(row.id, {
        limit: options.limit,
        ...(options.before === null ? {} : {before: options.before}),
      }),
    catch: (cause: unknown) =>
      EvlogError.isEvlogError(cause) && cause.code
        ? cause
        : engineErrors.CHAT_HISTORY_FAILED({step: 'load the saved transcript', ...causeFrom(cause)}),
  })
  return {messages, earlier: page?.truncated ? page.cursor : null}
})

const listedPages = Effect.fn('core.sessions.listedPages')(function* (
  chat: ChatContext,
  page: HarnessListPage,
): Effect.fn.Return<NativePage[], EvlogError> {
  const pages = yield* Effect.forEach(chat.harnesses, (harness) => loadNativePage(chat, harness, page), {
    concurrency: 'unbounded',
  })
  return pages.filter((native) => native !== null)
})

type ListedHit = Omit<SessionHit, 'resume'>

export const rpcSessionMeta = Effect.fn('core.sessions.rpcSessionMeta')(function* (
  chat: ChatContext,
  sessionId: SessionId,
) {
  const row = yield* rowById(chat.rows, sessionId)
  if (!row) return null
  const context = {store: chat.rows, running: yield* chat.plane.running()}
  return yield* buildSessionMeta(context, {row, native: yield* loadNativeMeta(chat, row)})
})

const sessionPage = Effect.fn('core.sessions.sessionPage')(function* (
  chat: ChatContext,
  input: SessionPageInput,
  search: string | null,
  loadNativePages: (page: HarnessListPage) => Effect.Effect<NativePage[], EvlogError>,
  returned: ListedHit[] = [],
): Effect.fn.Return<{sessions: ListedHit[]; next: HarnessListCursor | null}, EvlogError> {
  const page: HarnessListPage = {after: input.cursor ?? null, limit: input.limit - returned.length}
  const listed = yield* listSessionMetas({
    store: chat.rows,
    cwd: chat.cwd,
    publishCreated: chat.rows.publishCreated,
    ids: chat.rows.ids,
    nativePages: yield* loadNativePages(page),
    page,
    search,
    running: yield* chat.plane.running(),
    includeHidden: input.includeHidden ?? false,
    runtime: chat.runtime,
    transcriptExists: (row) => Effect.map(loadNativeMeta(chat, row), (meta) => meta !== undefined),
  })
  const counted = uniqBy([...returned, ...listed.sessions], (session) => session.id)
  if (counted.length >= input.limit || listed.next === null) return {sessions: counted, next: listed.next}
  return yield* sessionPage(chat, {...input, cursor: listed.next}, search, loadNativePages, counted)
})

function formatResume(chat: ChatContext, hit: ListedHit): string | null {
  const resume = chat.harnesses.find((harness) => harness.id === hit.harnessKind)?.resume
  if (hit.cwd === null || hit.native === null || resume === undefined) return null
  const {bin, args} = resume.command({cwd: hit.cwd, nativeId: hit.native.nativeId})
  const argv = [bin, ...args]
  if (platform() === 'win32') return `cd /d ${cmdQuote(hit.cwd)} && ${argv.map(cmdQuote).join(' ')}`
  return `cd ${shellQuote(hit.cwd)} && ${argv.map(shellQuote).join(' ')}`
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`
}

function cmdQuote(value: string): string {
  return `"${value.replace(/"/g, '""')}"`
}

export function buildHarnessMeta(harness: HarnessAdapter): HarnessMeta {
  return {
    id: harness.id,
    name: harness.displayName ?? harness.id,
    imageInput: harness.capabilities.imageInput,
    persistentPty: harness.tty !== undefined,
  }
}

function recoverWith<A>(harness: HarnessAdapter, fallback: A) {
  return (error: EvlogError) =>
    Log.warn('[core] a harness session read failed, using the fallback', {harness: harness.id, cause: error}).pipe(
      Effect.as(fallback),
    )
}

export const harnessModels = Effect.fn('core.sessions.harnessModels')(function* (
  harness: HarnessAdapter,
  signal?: AbortSignal,
) {
  const models = harness.models
  if (typeof models !== 'function') return models ?? []
  return yield* Effect.tryPromise({
    try: async (interrupted) => models({signal: signal ? AbortSignal.any([signal, interrupted]) : interrupted}),
    catch: (error) => harnessErrors.MODELS_NOT_LISTED({harness: harness.id, ...causeFrom(error)}),
  })
})

function listMenuModels(harness: HarnessAdapter) {
  return harnessModels(harness).pipe(
    Effect.map((models) => ({models, modelsFailed: false})),
    Effect.catch(recoverWith(harness, {models: [], modelsFailed: true})),
  )
}

const readDefaultModel = Effect.fn('core.sessions.defaultModel')(function* (harness: HarnessAdapter) {
  if (!harness.defaultModel) return null
  return yield* Effect.tryPromise({
    try: harness.defaultModel.bind(harness),
    catch: (error) => harnessErrors.DEFAULT_MODEL_NOT_READ({harness: harness.id, ...causeFrom(error)}),
  })
})

function checkHarnessLogin(harness: HarnessAdapter) {
  const loggedIn: HarnessLoginStatus = {loggedIn: true}
  const login = harness.login
  if (login === undefined) return Effect.succeed(loggedIn)
  return Effect.tryPromise({
    try: (signal) => login({signal, refresh: true}),
    catch: (error) => harnessErrors.LOGIN_NOT_CHECKED({harness: harness.id, ...causeFrom(error)}),
  }).pipe(Effect.catch(recoverWith(harness, loggedIn)))
}

export const buildHarnessMenuEntry = Effect.fn('core.rpc.harnessMenuEntry')(function* (harness: HarnessAdapter) {
  const [{models, modelsFailed}, login] = yield* Effect.all([listMenuModels(harness), checkHarnessLogin(harness)], {
    concurrency: 'unbounded',
  })
  const defaultModel =
    (yield* readDefaultModel(harness).pipe(Effect.catch(recoverWith(harness, null)))) ??
    (modelsFailed ? null : (models[0]?.id ?? null))
  const entry: HarnessMenuEntry = {...buildHarnessMeta(harness), models, defaultModel, modelsFailed, login}
  return entry
})

export function streamHarnessMenu(harnesses: readonly HarnessAdapter[]) {
  return Stream.fromIterable(harnesses.map((harness, index) => [index, harness] as const)).pipe(
    Stream.mapEffect(
      ([index, harness]) => buildHarnessMenuEntry(harness).pipe(Effect.map((entry) => ({index, entry}))),
      {concurrency: 'unbounded', unordered: true},
    ),
    Stream.mapAccum(
      () => harnesses.map((): HarnessMenuEntry | undefined => undefined),
      (settled, {index, entry}) => {
        const next = settled.with(index, entry)
        return [next, [next.filter((listed) => listed !== undefined)]] as const
      },
    ),
  )
}

const sameModel = (model: string | null = null) => (model === null ? isNull(sessions.model) : eq(sessions.model, model))

const sameEffort = (effort: ReasoningEffort | null = null) =>
  effort === null ? isNull(sessions.effort) : eq(sessions.effort, effort)

type SessionChoice = {sessionId: SessionId; model?: string; effort?: ReasoningEffort | null}

function keptEffort(effort: ReasoningEffort | null | undefined, efforts: readonly ReasoningEffort[]) {
  return effort !== null && effort !== undefined && efforts.includes(effort) ? effort : null
}

const checkSessionChoice = Effect.fn('core.sessions.checkChoice')(function* (
  chat: ChatContext,
  {choice, before, harness}: {choice: SessionChoice; before: SessionRecord | null; harness: HarnessAdapter},
): Effect.fn.Return<{effort: ReasoningEffort | null} | 'unknown' | 'unsupported', EvlogError> {
  const models = yield* harnessModels(harness, chat.signal)
  if (choice.model !== undefined && !models.some((listed) => listed.id === choice.model && !listed.disabled))
    return 'unknown'
  const modelId = choice.model ?? before?.model ?? (yield* readDefaultModel(harness)) ?? models[0]?.id
  const efforts = models.find((listed) => listed.id === modelId)?.efforts ?? []
  const effort = choice.effort === undefined ? keptEffort(before?.effort, efforts) : choice.effort
  if (effort !== null && !efforts.includes(effort)) return 'unsupported'
  return {effort}
})

export function switchSessionChoice(
  chat: ChatContext,
  choice: SessionChoice,
): Effect.Effect<'switched' | 'deleted' | 'unknownHarness' | 'unknown' | 'unsupported', EvlogError> {
  return Effect.gen(function* () {
    const before = yield* rowById(chat.rows, choice.sessionId)
    if (before !== null && before.deletedAt !== null) return 'deleted' as const
    const harness =
      before === null ? chat.defaultHarness : chat.harnesses.find((adapter) => adapter.id === before.harnessKind)
    if (harness === undefined) return 'unknownHarness' as const
    const checked = yield* checkSessionChoice(chat, {choice, before, harness})
    if (typeof checked === 'string') return checked
    yield* ensureRow(chat.rows, choice.sessionId)
    const written = yield* chat.db
      .update(sessions)
      .set({model: choice.model, effort: checked.effort, updatedAt: Date.now()})
      .where(
        and(
          eq(sessions.id, choice.sessionId),
          isNull(sessions.deletedAt),
          eq(sessions.harnessKind, harness.id),
          sameModel(before?.model),
          sameEffort(before?.effort),
        ),
      )
      .returning({id: sessions.id})
      .pipe(Effect.mapError((cause: unknown) => engineErrors.SESSION_CHOICE_FAILED(causeFrom(cause))))
    if (written.length > 0) return 'switched' as const
    return yield* switchSessionChoice(chat, choice)
  })
}

type SessionSearch = ReturnType<typeof createSessionSearch>

type SessionPageInput = {includeHidden?: boolean; cursor?: HarnessListCursor | null; limit: number}

export const listedSessionPage = Effect.fn('core.sessions.listedSessionPage')(function* (
  chat: ChatContext,
  search: Pick<SessionSearch, 'listed'>,
  input: SessionPageInput,
): Effect.fn.Return<{sessions: ListedHit[]; next: HarnessListCursor | null}, EvlogError> {
  const page = yield* sessionPage(chat, input, null, (cursorPage) => listedPages(chat, cursorPage))
  search.listed()
  return page
})

export function searchedSessionPage(
  chat: ChatContext,
  search: Pick<SessionSearch, 'pages'>,
  input: SessionPageInput & {term: string; everywhere: boolean},
) {
  return sessionPage(chat, input, input.term, (cursorPage) =>
    Effect.tryPromise({
      try: () => search.pages(input.term, cursorPage, input.everywhere),
      catch: (cause) => engineErrors.SESSIONS_NOT_LISTED(causeFrom(cause)),
    }),
  )
}

export function sessionsRouter(deps: RpcDeps): ContractedRouter<typeof contract.sessions, EngineRpcContext> {
  const chat = deps.chat
  const scope = chat.rows
  const search = deps.search
  return {
    list: os.sessions.list.handler(
      handlerGen(function* ({input}) {
        return yield* listedSessionPage(chat, search, input)
      }),
    ),
    changes: os.sessions.changes.handler(
      handlerGen(function* ({signal}) {
        return yield* Effect.sync(() => search.changes(signal))
      }),
    ),
    search: os.sessions.search.handler(
      handlerGen(function* ({input}) {
        const page = yield* searchedSessionPage(chat, search, input)
        return {...page, sessions: page.sessions.map((hit) => ({...hit, resume: formatResume(chat, hit)}))}
      }),
    ),
    get: os.sessions.get.handler(
      handlerGen(function* ({input}) {
        const meta = yield* rpcSessionMeta(chat, input.sessionId)
        if (meta === null) return yield* Effect.fail(engineErrors.NOT_FOUND())
        return meta
      }),
    ),
    preview: os.sessions.preview.handler(
      handlerGen(function* ({input, signal}) {
        const options = {limit: input.limit, before: input.before, signal}
        const page =
          'sessionId' in input
            ? yield* loadSavedPage(chat, {row: yield* rowById(scope, input.sessionId), options})
            : yield* loadTranscriptTail(chat, {
                harnessKind: input.harness,
                nativeId: input.nativeId,
                cwd: input.cwd ?? chat.cwd,
                options,
              })
        if (page === null) return yield* Effect.fail(engineErrors.NOT_FOUND())
        if ('cwd' in input && input.cwd !== undefined) search.cover(input.cwd)
        return page
      }),
    ),
    create: os.sessions.create.handler(
      handlerGen(function* () {
        const {sessionId} = yield* createChatSession(scope)
        const session = yield* rpcSessionMeta(chat, sessionId)
        if (session === null) return yield* Effect.fail(engineErrors.SESSION_VANISHED({sessionId}))
        return {sessionId, session}
      }),
    ),
    resolve: os.sessions.resolve.handler(
      handlerGen(function* ({input, context}) {
        const caller = hubOrigin((header) => rpcHeader(context, header))
        const harnessKind = input.harnessKind ?? caller?.harnessKind ?? undefined
        return yield* resolveRow(scope, {id: input.id, harnessKind})
      }),
    ),
    open: os.sessions.open.handler(
      handlerGen(function* ({input}) {
        const opened = yield* openNativeRow(scope, input)
        if (opened === null) return yield* Effect.fail(engineErrors.NOT_FOUND())
        return opened
      }),
    ),
    restore: os.sessions.restore.handler(
      handlerGen(function* ({input}) {
        yield* restoreRow(scope, input.sessionId)
        return {sessionId: input.sessionId}
      }),
    ),
    rename: os.sessions.rename.handler(
      handlerGen(function* ({input}) {
        const outcome = yield* Effect.tryPromise({
          try: () => renameSession({store: scope, search, pluginHost: deps.pluginHost}, input.sessionId, input.title),
          catch: (cause: unknown) =>
            EvlogError.isEvlogError(cause) && cause.code ? cause : engineErrors.SESSION_RENAME_FAILED(causeFrom(cause)),
        })
        if (outcome === 'missing') return yield* Effect.fail(engineErrors.NOT_FOUND())
        return outcome
      }),
    ),
    delete: os.sessions.delete.handler(
      handlerGen(function* ({input}) {
        yield* Effect.tryPromise({
          try: () =>
            deleteSession(
              {store: scope, plane: chat.plane, runtime: deps.runtime, pluginHost: deps.pluginHost},
              input.sessionId,
            ),
          catch: (cause: unknown) =>
            EvlogError.isEvlogError(cause) && cause.code ? cause : engineErrors.SESSION_DELETE_FAILED(causeFrom(cause)),
        })
        return {ok: true as const}
      }),
    ),
    model: os.sessions.model.handler(
      handlerGen(function* ({input}) {
        const outcome = yield* switchSessionChoice(chat, {sessionId: input.sessionId, model: input.model})
        if (outcome === 'deleted') return yield* Effect.fail(deletedSessionError(input.sessionId))
        if (outcome === 'unknownHarness') return yield* Effect.fail(engineErrors.UNKNOWN_HARNESS())
        if (outcome === 'unknown') return yield* Effect.fail(engineErrors.UNKNOWN_MODEL())
        return {model: input.model}
      }),
    ),
    switchHarness: os.sessions.switchHarness.handler(
      handlerGen(function* ({input}) {
        yield* ensureRow(scope, input.sessionId)
        const row = yield* rowById(scope, input.sessionId)
        if (!row) return yield* Effect.fail(engineErrors.NOT_FOUND())
        const target = chat.harnesses.find((harness) => harness.id === input.harnessId)
        if (!target) return yield* Effect.fail(engineErrors.UNKNOWN_HARNESS())
        if (row.harnessKind === target.id) return {harnessId: target.id}
        if (
          yield* Effect.tryPromise({
            try: () => chat.plane.live(input.sessionId),
            catch: (cause: unknown) =>
              EvlogError.isEvlogError(cause) && cause.code ? cause : engineErrors.RUN_LOOKUP_FAILED(causeFrom(cause)),
          })
        )
          return yield* Effect.fail(engineErrors.SESSION_RUNNING())
        const model = input.model ?? null
        if (model !== null) {
          const models = yield* harnessModels(target, chat.signal)
          if (!models.some((listed) => listed.id === model && !listed.disabled))
            return yield* Effect.fail(
              engineErrors.UNKNOWN_MODEL({message: 'the target harness does not offer that model'}),
            )
        }
        if (chat.plane.driving(input.sessionId)) return yield* Effect.fail(engineErrors.SESSION_RUNNING())
        yield* switchRowHarness(scope, {sessionId: input.sessionId, harnessKind: target.id, model})
        return {harnessId: target.id}
      }),
    ),
    compact: os.sessions.compact.handler(
      handlerGen(function* ({input}) {
        const row = yield* rowById(scope, input.sessionId)
        if (row === null) return yield* Effect.fail(engineErrors.NOT_FOUND())
        if (row.deletedAt !== null) return yield* Effect.fail(deletedSessionError(input.sessionId))
        yield* Effect.tryPromise({
          try: () => deps.runtime.forSession(input.sessionId).run.compact(),
          catch: (cause: unknown) =>
            EvlogError.isEvlogError(cause) && cause.code ? cause : engineErrors.COMPACTION_FAILED(causeFrom(cause)),
        })
        return {ok: true as const}
      }),
    ),
  }
}
