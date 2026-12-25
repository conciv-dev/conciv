import {platform} from 'node:os'
import {handlerGen} from '@orpc/effect'
import {Effect, Stream} from 'effect'
import {and, eq, isNull} from 'drizzle-orm'
import {uniqBy} from 'es-toolkit'
import type {ContractedRouter} from '@orpc/server'
import {type contract, type SessionHit, type SessionMeta} from '@conciv/protocol'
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
  HarnessSessionMeta,
  TranscriptCursor,
  TranscriptPage,
  TranscriptTailOptions,
} from '@conciv/types/harness-types'
import {resolveHarnessModels, type HarnessAdapter} from '@conciv/harness'
import {rpcHeader} from '@conciv/types/rpc-types'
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
import {inSpan} from '../../../ai.js'
import {causeFrom, engineErrors, harnessErrors} from '@conciv/errors'
import type {EvlogError} from 'evlog'
import {Log} from '@internal/log'
import {attempt} from '../../lib/attempt.js'

async function loadNativePage(
  chat: ChatContext,
  harness: HarnessAdapter,
  page: HarnessListPage,
): Promise<NativePage | null> {
  const history = harness.history
  if (!harness.capabilities.transcriptHistory || history === undefined) return null
  try {
    const listed = await inSpan(chat.tracer, 'Sessions.listNative', {'conciv.harness.id': harness.id}, () =>
      history.list({cwd: chat.cwd}, page),
    )
    return {harnessKind: harness.id, page: listed}
  } catch (error) {
    chat.runtime.logInUnit(
      'sessions.list',
      Log.error('[core] listing the native sessions failed, its sessions list from their rows', {
        harness: harness.id,
        cause: error,
      }),
    )
    return null
  }
}

async function loadNativeMeta(chat: ChatContext, row: SessionRecord): Promise<HarnessSessionMeta | undefined> {
  const nativeId = row.harnessSessionId
  const history = chat.harnesses.find((harness) => harness.id === row.harnessKind)?.history
  if (nativeId === null || history === undefined) return undefined
  try {
    const meta = await inSpan(chat.tracer, 'Sessions.readNativeMeta', {'conciv.harness.id': row.harnessKind}, () =>
      history.meta(chat.cwd, nativeId),
    )
    return meta ?? undefined
  } catch (error) {
    chat.runtime.logInUnit(
      'sessions.list',
      Log.error('[core] reading a native session failed', {harness: row.harnessKind, nativeId, cause: error}),
    )
    return undefined
  }
}

function nullWhenFirstPageEmpty(page: TranscriptPage, before: TranscriptCursor | null): TranscriptPage | null {
  return page.messages.length === 0 && page.earlier === null && before === null ? null : page
}

async function loadTranscriptTail(
  chat: ChatContext,
  harnessKind: string,
  nativeId: HarnessSessionId,
  cwd: string,
  options: TranscriptTailOptions,
): Promise<TranscriptPage | null> {
  const history = chat.harnesses.find((harness) => harness.id === harnessKind)?.history
  if (history === undefined)
    return loadSavedPage(chat, await rowByNativeRef(chat.rows, {harnessKind, cwd, nativeId}), options)
  if (history.withinProject && !(await history.withinProject(cwd, nativeId))) return null
  try {
    const page = await inSpan(chat.tracer, 'Sessions.readTranscriptTail', {'conciv.harness.id': harnessKind}, () =>
      history.tail(cwd, nativeId, options),
    )
    return nullWhenFirstPageEmpty(page, options.before)
  } catch (error) {
    if (options.signal?.aborted) throw error
    chat.runtime.logInUnit(
      'sessions.list',
      Log.error('[core] previewing a native session failed', {harness: harnessKind, nativeId, cause: error}),
    )
    return null
  }
}

async function loadSavedPage(
  chat: ChatContext,
  row: SessionRecord | null,
  options: TranscriptTailOptions,
): Promise<TranscriptPage | null> {
  if (row === null) return null
  const {messages, page} = await chat.plane.hydrate(row.id, {
    limit: options.limit,
    ...(options.before === null ? {} : {before: options.before}),
  })
  return {messages, earlier: page?.truncated ? page.cursor : null}
}

async function listedPages(chat: ChatContext, page: HarnessListPage): Promise<NativePage[]> {
  const pages = await Promise.all(chat.harnesses.map((harness) => loadNativePage(chat, harness, page)))
  return pages.filter((native) => native !== null)
}

type ListedHit = Omit<SessionHit, 'resume'>

export async function rpcSessionMeta(chat: ChatContext, sessionId: SessionId): Promise<SessionMeta | null> {
  const row = await rowById(chat.rows, sessionId)
  if (!row) return null
  const context = {store: chat.rows, running: await chat.plane.running()}
  return buildSessionMeta(context, {row, native: await loadNativeMeta(chat, row)})
}

async function sessionPage(
  chat: ChatContext,
  input: SessionPageInput,
  search: string | null,
  loadNativePages: (page: HarnessListPage) => Promise<NativePage[]>,
  returned: ListedHit[] = [],
): Promise<{sessions: ListedHit[]; next: HarnessListCursor | null}> {
  const page: HarnessListPage = {after: input.cursor ?? null, limit: input.limit - returned.length}
  const listed = await listSessionMetas({
    store: chat.rows,
    cwd: chat.cwd,
    publishCreated: chat.rows.publishCreated,
    ids: chat.rows.ids,
    nativePages: await loadNativePages(page),
    page,
    search,
    running: await chat.plane.running(),
    includeHidden: input.includeHidden ?? false,
    runtime: chat.runtime,
    transcriptExists: async (row) => (await loadNativeMeta(chat, row)) !== undefined,
  })
  const counted = uniqBy([...returned, ...listed.sessions], (session) => session.id)
  if (counted.length >= input.limit || listed.next === null) return {sessions: counted, next: listed.next}
  return sessionPage(chat, {...input, cursor: listed.next}, search, loadNativePages, counted)
}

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

function listMenuModels(harness: HarnessAdapter) {
  return Effect.tryPromise({
    try: (signal) => resolveHarnessModels(harness, {signal}),
    catch: (error) => harnessErrors.MODELS_NOT_LISTED({harness: harness.id, ...causeFrom(error)}),
  }).pipe(
    Effect.map((models) => ({models, modelsFailed: false})),
    Effect.catch(recoverWith(harness, {models: [], modelsFailed: true})),
  )
}

function readDefaultModel(harness: HarnessAdapter) {
  return Effect.tryPromise({
    try: async () => (await harness.defaultModel?.()) ?? null,
    catch: (error) => harnessErrors.DEFAULT_MODEL_NOT_READ({harness: harness.id, ...causeFrom(error)}),
  }).pipe(Effect.catch(recoverWith(harness, null)))
}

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
  const defaultModel = (yield* readDefaultModel(harness)) ?? (modelsFailed ? null : (models[0]?.id ?? null))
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

async function ensuredRow(chat: ChatContext, sessionId: SessionId): Promise<SessionRecord | null> {
  await ensureRow(chat.rows, sessionId)
  return rowById(chat.rows, sessionId)
}

type SessionChoice = {sessionId: SessionId; model?: string; effort?: ReasoningEffort | null}

function keptEffort(effort: ReasoningEffort | null | undefined, efforts: readonly ReasoningEffort[]) {
  return effort !== null && effort !== undefined && efforts.includes(effort) ? effort : null
}

async function readFallbackModel(harness: HarnessAdapter, firstListed: string | undefined) {
  return (await harness.defaultModel?.()) ?? firstListed
}

async function checkSessionChoice(
  chat: ChatContext,
  {choice, before, harness}: {choice: SessionChoice; before: SessionRecord | null; harness: HarnessAdapter},
): Promise<{effort: ReasoningEffort | null} | 'unknown' | 'unsupported'> {
  const models = await resolveHarnessModels(harness, {signal: chat.signal})
  if (choice.model !== undefined && !models.some((listed) => listed.id === choice.model && !listed.disabled))
    return 'unknown'
  const modelId = choice.model ?? before?.model ?? (await readFallbackModel(harness, models[0]?.id))
  const efforts = models.find((listed) => listed.id === modelId)?.efforts ?? []
  const effort = choice.effort === undefined ? keptEffort(before?.effort, efforts) : choice.effort
  if (effort !== null && !efforts.includes(effort)) return 'unsupported'
  return {effort}
}

export function switchSessionChoice(
  chat: ChatContext,
  choice: SessionChoice,
): Effect.Effect<'switched' | 'deleted' | 'unknownHarness' | 'unknown' | 'unsupported', EvlogError> {
  return Effect.gen(function* () {
    const before = yield* attempt('read the session', () => rowById(chat.rows, choice.sessionId))
    if (before !== null && before.deletedAt !== null) return 'deleted' as const
    const harness =
      before === null ? chat.defaultHarness : chat.harnesses.find((adapter) => adapter.id === before.harnessKind)
    if (harness === undefined) return 'unknownHarness' as const
    const checked = yield* attempt('validate the session choice', () =>
      checkSessionChoice(chat, {choice, before, harness}),
    )
    if (typeof checked === 'string') return checked
    yield* attempt('ensure the session exists', () => ensureRow(chat.rows, choice.sessionId))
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
      .pipe(Effect.orDie)
    if (written.length > 0) return 'switched' as const
    return yield* switchSessionChoice(chat, choice)
  })
}

type SessionSearch = ReturnType<typeof createSessionSearch>

type SessionPageInput = {includeHidden?: boolean; cursor?: HarnessListCursor | null; limit: number}

export async function listedSessionPage(
  chat: ChatContext,
  search: Pick<SessionSearch, 'listed'>,
  input: SessionPageInput,
): Promise<{sessions: ListedHit[]; next: HarnessListCursor | null}> {
  const page = await sessionPage(chat, input, null, (cursorPage) => listedPages(chat, cursorPage))
  search.listed()
  return page
}

export function searchedSessionPage(
  chat: ChatContext,
  search: Pick<SessionSearch, 'pages'>,
  input: SessionPageInput & {term: string; everywhere: boolean},
): Promise<{sessions: ListedHit[]; next: HarnessListCursor | null}> {
  return sessionPage(chat, input, input.term, (cursorPage) => search.pages(input.term, cursorPage, input.everywhere))
}

export function sessionsRouter(deps: RpcDeps): ContractedRouter<typeof contract.sessions, EngineRpcContext> {
  const chat = deps.chat
  const scope = chat.rows
  const search = deps.search
  return {
    list: os.sessions.list.handler(
      handlerGen(function* ({input}) {
        return yield* attempt('list sessions', () => listedSessionPage(chat, search, input))
      }),
    ),
    changes: os.sessions.changes.handler(
      handlerGen(function* ({signal}) {
        return yield* Effect.sync(() => search.changes(signal))
      }),
    ),
    search: os.sessions.search.handler(
      handlerGen(function* ({input}) {
        const page = yield* attempt('search sessions', () => searchedSessionPage(chat, search, input))
        return {...page, sessions: page.sessions.map((hit) => ({...hit, resume: formatResume(chat, hit)}))}
      }),
    ),
    get: os.sessions.get.handler(
      handlerGen(function* ({input}) {
        const meta = yield* attempt('read session metadata', () => rpcSessionMeta(chat, input.sessionId))
        if (meta === null) return yield* Effect.fail(engineErrors.NOT_FOUND())
        return meta
      }),
    ),
    preview: os.sessions.preview.handler(
      handlerGen(function* ({input, signal}) {
        const options = {limit: input.limit, before: input.before, signal}
        const page = yield* attempt('load the transcript', async () =>
          'sessionId' in input
            ? loadSavedPage(chat, await rowById(scope, input.sessionId), options)
            : loadTranscriptTail(chat, input.harness, input.nativeId, input.cwd ?? chat.cwd, options),
        )
        if (page === null) return yield* Effect.fail(engineErrors.NOT_FOUND())
        if ('cwd' in input && input.cwd !== undefined) search.cover(input.cwd)
        return page
      }),
    ),
    create: os.sessions.create.handler(
      handlerGen(function* () {
        return yield* attempt('create the session', async () => {
          const {sessionId} = await createChatSession(scope)
          const session = await rpcSessionMeta(chat, sessionId)
          if (session === null) throw engineErrors.SESSION_VANISHED({sessionId})
          return {sessionId, session}
        })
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
        const opened = yield* attempt('open the native session', () => openNativeRow(scope, input))
        if (opened === null) return yield* Effect.fail(engineErrors.NOT_FOUND())
        return opened
      }),
    ),
    restore: os.sessions.restore.handler(
      handlerGen(function* ({input}) {
        yield* attempt('restore the session', () => restoreRow(scope, input.sessionId))
        return {sessionId: input.sessionId}
      }),
    ),
    rename: os.sessions.rename.handler(
      handlerGen(function* ({input}) {
        const outcome = yield* attempt('rename the session', () =>
          renameSession({store: scope, search, pluginHost: deps.pluginHost}, input.sessionId, input.title),
        )
        if (outcome === 'missing') return yield* Effect.fail(engineErrors.NOT_FOUND())
        return outcome
      }),
    ),
    delete: os.sessions.delete.handler(
      handlerGen(function* ({input}) {
        yield* attempt('delete the session', () =>
          deleteSession(
            {store: scope, plane: chat.plane, runtime: deps.runtime, pluginHost: deps.pluginHost},
            input.sessionId,
          ),
        )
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
        const row = yield* attempt('ensure the session exists', () => ensuredRow(chat, input.sessionId))
        if (!row) return yield* Effect.fail(engineErrors.NOT_FOUND())
        const target = chat.harnesses.find((harness) => harness.id === input.harnessId)
        if (!target) return yield* Effect.fail(engineErrors.UNKNOWN_HARNESS())
        if (row.harnessKind === target.id) return {harnessId: target.id}
        if (yield* attempt('check for live runs', () => chat.plane.live(input.sessionId)))
          return yield* Effect.fail(engineErrors.SESSION_RUNNING())
        const model = input.model ?? null
        if (model !== null) {
          const models = yield* attempt('list target harness models', () =>
            resolveHarnessModels(target, {signal: chat.signal}),
          )
          if (!models.some((listed) => listed.id === model && !listed.disabled))
            return yield* Effect.fail(
              engineErrors.UNKNOWN_MODEL({message: 'the target harness does not offer that model'}),
            )
        }
        if (chat.plane.driving(input.sessionId)) return yield* Effect.fail(engineErrors.SESSION_RUNNING())
        yield* attempt('switch harnesses', () =>
          switchRowHarness(scope, {sessionId: input.sessionId, harnessKind: target.id, model}),
        )
        return {harnessId: target.id}
      }),
    ),
    compact: os.sessions.compact.handler(
      handlerGen(function* ({input}) {
        const row = yield* attempt('read the session', () => rowById(scope, input.sessionId))
        if (row === null) return yield* Effect.fail(engineErrors.NOT_FOUND())
        if (row.deletedAt !== null) return yield* Effect.fail(deletedSessionError(input.sessionId))
        yield* attempt('compact the session', () => deps.runtime.forSession(input.sessionId).run.compact())
        return {ok: true as const}
      }),
    ),
  }
}
