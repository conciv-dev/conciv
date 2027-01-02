import {z} from 'zod'
import {Effect} from 'effect'
import {join} from 'node:path'
import {FileSystem} from 'effect'
import {sameCwd} from '../cwd.js'
import {pageAfter} from '../page.js'
import {Log} from '@internal/log/effect'
import type {SQLInputValue} from 'node:sqlite'
import {parseJsonOrNull} from '../init/json.js'
import {readHead} from '../_shared/read-head.js'
import {tailLines} from '../_shared/tail-lines.js'
import {defineHistory} from '../_shared/history.js'
import {whenMissing} from '../_shared/when-missing.js'
import {withDatabase} from '../_shared/read-database.js'
import {HarnessSessionId} from '@conciv/types/chat-types'
import {foldJsonlFileEffect} from '../_shared/fold-jsonl-file.js'
import type {ChatMessage, ChatPart} from '@conciv/types/chat-message-types'
import {containedPath, containedRealPath, resolveRealPath} from '../_shared/contained-path.js'
import type {
  HarnessHistory,
  HarnessListPage,
  HarnessListScope,
  TranscriptPage,
  TranscriptTailOptions,
} from '@conciv/types/harness-types'

const MAX_TITLE = 80
const MAX_PREVIEW = 200

export function stateDbPath(home: string): string {
  return join(home, 'state_5.sqlite')
}

export function sessionsRoot(home: string): string {
  return join(home, 'sessions')
}

const ThreadRowSchema = z
  .object({
    id: HarnessSessionId,
    rollout_path: z.string(),
    cwd: z.string(),
    title: z.string().nullish(),
    first_user_message: z.string().nullish(),
    preview: z.string().nullish(),
    model: z.string().nullish(),
    tokens_used: z.number().nullish(),
    created_at: z.number().nullish(),
    updated_at: z.number().nullish(),
    created_at_ms: z.number().nullish(),
    updated_at_ms: z.number().nullish(),
  })
  .loose()

type ThreadRow = z.infer<typeof ThreadRowSchema>

const THREAD_COLUMNS =
  'id, rollout_path, cwd, title, first_user_message, preview, model, tokens_used, created_at, updated_at, created_at_ms, updated_at_ms'

const UPDATED_MS =
  'cast(round(case when updated_at_ms > 0 then updated_at_ms else coalesce(updated_at, 0) * 1000 end) as integer)'

const LIST_THREADS = `select ${THREAD_COLUMNS} from threads where (? is null or cwd = ?) and archived = 0 and (? is null or (${UPDATED_MS}, id) < (?, ?)) order by ${UPDATED_MS} desc, id desc limit ?`
const THREAD_BY_ID = `select ${THREAD_COLUMNS} from threads where id = ? limit 1`
const PROJECT_THREAD = `select ${THREAD_COLUMNS} from threads where id = ? and cwd = ? limit 1`

const threadRows = Effect.fn('core.history.threadRows')(function* (
  dbPath: string,
  sql: string,
  params: SQLInputValue[],
) {
  const rows = yield* withDatabase<readonly unknown[]>(dbPath, [], (db) => db.unsafe(sql, params))
  const valid = rows.flatMap((row) => {
    const parsed = ThreadRowSchema.safeParse(row)
    return parsed.success ? [parsed.data] : []
  })
  if (valid.length !== rows.length)
    yield* Log.error('Codex history contains unreadable threads', {count: rows.length - valid.length})
  return valid
})

function condense(value: string | null | undefined, max: number): string {
  return (value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
}

function firstText(row: ThreadRow): string {
  return (
    condense(row.title, MAX_TITLE) || condense(row.first_user_message, MAX_TITLE) || condense(row.preview, MAX_TITLE)
  )
}

function millis(ms: number | null | undefined, seconds: number | null | undefined): number {
  if (typeof ms === 'number' && ms > 0) return Math.round(ms)
  return typeof seconds === 'number' ? Math.round(seconds * 1000) : 0
}

const EnvelopeSchema = z.object({type: z.string(), payload: z.unknown().optional()}).loose()

function parsePayload(line: string): unknown {
  try {
    const parsed = EnvelopeSchema.safeParse(JSON.parse(line))
    return parsed.success ? parsed.data.payload : null
  } catch {
    return null
  }
}

const SessionMetaPayloadSchema = z.object({cwd: z.string().optional(), session_id: z.string().optional()}).loose()
const UserMessagePayloadSchema = z.object({type: z.literal('user_message'), message: z.string()}).loose()
const AgentMessagePayloadSchema = z.object({type: z.literal('agent_message'), message: z.string()}).loose()
const FunctionCallPayloadSchema = z
  .object({
    type: z.literal('function_call'),
    name: z.string(),
    namespace: z.string().nullish(),
    arguments: z.string().optional(),
    call_id: z.string(),
  })
  .loose()
const CustomToolCallPayloadSchema = z
  .object({type: z.literal('custom_tool_call'), name: z.string(), input: z.string().optional(), call_id: z.string()})
  .loose()
const ToolOutputPayloadSchema = z
  .object({
    type: z.enum(['function_call_output', 'custom_tool_call_output']),
    call_id: z.string(),
    output: z.unknown().optional(),
  })
  .loose()
const TokenCountPayloadSchema = z
  .object({
    type: z.literal('token_count'),
    info: z
      .object({total_token_usage: z.object({total_tokens: z.number()}).loose()})
      .loose()
      .nullish(),
  })
  .loose()

export function rolloutCwd(raw: string): string | null {
  for (const line of raw.split('\n')) {
    const found = sessionMetaCwd(line)
    if (found !== undefined) return found
  }
  return null
}

function sessionMetaCwd(line: string): string | null | undefined {
  const trimmed = line.trim()
  if (!trimmed) return undefined
  const parsed = EnvelopeSchema.safeParse(parseJsonOrNull(trimmed))
  if (!parsed.success || parsed.data.type !== 'session_meta') return undefined
  const meta = SessionMetaPayloadSchema.safeParse(parsed.data.payload)
  return meta.success ? (meta.data.cwd ?? null) : null
}

function outputText(raw: unknown): string {
  if (typeof raw === 'string') return raw
  return JSON.stringify(raw ?? '')
}

function toolName(name: string, namespace: string | null | undefined): string {
  return namespace ? `${namespace}__${name}` : name
}

function hasCall(message: ChatMessage, callId: string): boolean {
  return message.parts.some((part) => part.type === 'tool-call' && part.id === callId)
}

type SpineEvent =
  | {kind: 'user'; text: string}
  | {kind: 'assistant'; text: string}
  | {kind: 'call'; callId: string; part: ChatPart}
  | {kind: 'output'; callId: string; part: ChatPart}

function spineEvent(payload: unknown): SpineEvent | null {
  const user = UserMessagePayloadSchema.safeParse(payload)
  if (user.success) return {kind: 'user', text: user.data.message}

  const agent = AgentMessagePayloadSchema.safeParse(payload)
  if (agent.success) return {kind: 'assistant', text: agent.data.message}

  const call = FunctionCallPayloadSchema.safeParse(payload)
  if (call.success) {
    return {
      kind: 'call',
      callId: call.data.call_id,
      part: {
        type: 'tool-call',
        id: call.data.call_id,
        name: toolName(call.data.name, call.data.namespace),
        arguments: call.data.arguments ?? '{}',
        state: 'input-complete',
      },
    }
  }

  const custom = CustomToolCallPayloadSchema.safeParse(payload)
  if (custom.success) {
    return {
      kind: 'call',
      callId: custom.data.call_id,
      part: {
        type: 'tool-call',
        id: custom.data.call_id,
        name: custom.data.name,
        arguments: JSON.stringify({input: custom.data.input ?? ''}),
        state: 'input-complete',
      },
    }
  }

  const output = ToolOutputPayloadSchema.safeParse(payload)
  if (!output.success) return null
  return {
    kind: 'output',
    callId: output.data.call_id,
    part: {
      type: 'tool-result',
      toolCallId: output.data.call_id,
      content: outputText(output.data.output),
      state: 'complete',
    },
  }
}

type CodexSpine = {messages: ChatMessage[]; sessionId: string}

function openMessage(spine: CodexSpine, role: 'user' | 'assistant', parts: ChatPart[], offset: number): void {
  spine.messages.push({id: `${spine.sessionId}:o${offset}`, role, parts})
}

function appendAssistant(spine: CodexSpine, part: ChatPart, offset: number): void {
  const last = spine.messages.at(-1)
  if (last?.role === 'assistant') last.parts.push(part)
  else openMessage(spine, 'assistant', [part], offset)
}

function attachOutput(spine: CodexSpine, callId: string, part: ChatPart, offset: number): void {
  const owner = spine.messages.findLast((message) => hasCall(message, callId))
  if (owner) owner.parts.push(part)
  else appendAssistant(spine, part, offset)
}

function applyEvent(spine: CodexSpine, event: SpineEvent, offset: number): CodexSpine {
  if (event.kind === 'user') {
    if (event.text.trim()) openMessage(spine, 'user', [{type: 'text', content: event.text}], offset)
    return spine
  }
  if (event.kind === 'assistant') {
    if (event.text.trim()) appendAssistant(spine, {type: 'text', content: event.text}, offset)
    return spine
  }
  if (event.kind === 'call') {
    appendAssistant(spine, event.part, offset)
    return spine
  }
  attachOutput(spine, event.callId, event.part, offset)
  return spine
}

function emptySpine(sessionId: string): CodexSpine {
  return {messages: [], sessionId}
}

function lineEvent(line: string): SpineEvent | null {
  const trimmed = line.trim()
  if (!trimmed) return null
  const payload = parsePayload(trimmed)
  return payload ? spineEvent(payload) : null
}

function foldLine(spine: CodexSpine, line: string, offset: number): CodexSpine {
  const event = lineEvent(line)
  return event ? applyEvent(spine, event, offset) : spine
}

function contextTokensFromLine(line: string): number | undefined {
  const trimmed = line.trim()
  if (!trimmed) return undefined
  const parsed = TokenCountPayloadSchema.safeParse(parsePayload(trimmed))
  return parsed.success ? parsed.data.info?.total_token_usage.total_tokens : undefined
}

const scanForRollout = Effect.fn('core.history.scanForRollout')(function* (home: string, sessionId: string) {
  const root = sessionsRoot(home)
  const fs = yield* FileSystem.FileSystem
  const suffix = `-${sessionId}.jsonl`
  const names = yield* fs.readDirectory(root, {recursive: true}).pipe(Effect.catch(whenMissing<string[]>([])))
  for (const name of names) {
    if (!name.endsWith(suffix)) continue
    const path = join(root, name)
    const info = yield* fs.stat(path).pipe(Effect.catch(whenMissing(null)))
    if (info?.type === 'File') return yield* containedPath(home, path)
  }
  return null
})

export const rolloutPath = Effect.fn('core.history.rolloutPath')(function* (home: string, sessionId: string) {
  const row = (yield* threadRows(stateDbPath(home), THREAD_BY_ID, [sessionId])).at(0)
  const path = row ? yield* containedPath(home, row.rollout_path) : null
  return path ?? (yield* scanForRollout(home, sessionId))
})

function recordedCwd(path: string) {
  return readHead(path).pipe(Effect.map(rolloutCwd), Effect.catch(whenMissing(null)))
}

const rolloutWithinProject = Effect.fn('core.history.rolloutWithinProject')(function* (
  home: string,
  cwd: string,
  sessionId: string,
) {
  const path = yield* rolloutPath(home, sessionId)
  const found = path === null ? null : yield* recordedCwd(path)
  return found !== null && sameCwd(found, cwd)
})

type RolloutFold = {spine: CodexSpine; cwd: string | null | undefined}

function foldRolloutLine(state: RolloutFold, line: string, offset: number): RolloutFold {
  if (state.cwd === undefined) state.cwd = sessionMetaCwd(line)
  state.spine = foldLine(state.spine, line, offset)
  return state
}

const transcriptMessages = Effect.fn('core.history.transcriptMessages')(function* (
  home: string,
  cwd: string,
  sessionId: string,
  options: {signal?: AbortSignal} = {},
) {
  const path = yield* rolloutPath(home, sessionId)
  if (!path) return []
  const empty: RolloutFold = {spine: emptySpine(sessionId), cwd: undefined}
  const folded = yield* foldJsonlFileEffect(path, empty, foldRolloutLine, options).pipe(Effect.catch(whenMissing(null)))
  if (folded === null || typeof folded.cwd !== 'string' || !sameCwd(folded.cwd, cwd)) return []
  return folded.spine.messages
})

const listSessions = Effect.fn('core.history.listSessions')(function* (
  home: string,
  scope: HarnessListScope,
  page: HarnessListPage,
) {
  const after = page.after
  const [realHome, projectCwd] = yield* Effect.all(
    [resolveRealPath(home), 'cwd' in scope ? resolveRealPath(scope.cwd) : Effect.succeed(null)],
    {concurrency: 2},
  )
  const rows = yield* threadRows(stateDbPath(home), LIST_THREADS, [
    projectCwd,
    projectCwd,
    after?.updatedAt ?? null,
    after?.updatedAt ?? null,
    after?.id ?? null,
    page.limit + 1,
  ])
  const paged = pageAfter(rows, page, (row) => ({updatedAt: millis(row.updated_at_ms, row.updated_at), id: row.id}))
  const metas = yield* Effect.forEach(paged.items, (row) => threadMeta(realHome, row), {concurrency: 'unbounded'})
  return {sessions: metas.filter((meta) => meta !== null), next: paged.next}
})

const threadMeta = Effect.fn('core.history.threadMeta')(function* (realHome: string, row: ThreadRow) {
  const path = yield* containedRealPath(realHome, row.rollout_path)
  if (path === null) return null
  const info = yield* (yield* FileSystem.FileSystem).stat(path).pipe(Effect.catch(whenMissing(null)))
  if (info === null) return null
  return {
    id: row.id,
    cwd: row.cwd,
    derivedTitle: firstText(row),
    updatedAt: millis(row.updated_at_ms, row.updated_at),
    sizeBytes: Number(info.size),
    model: row.model ?? null,
    totalTokens: row.tokens_used ?? 0,
    lastMessage: condense(row.preview, MAX_PREVIEW) || null,
    createdAt: millis(row.created_at_ms, row.created_at),
  }
})

const storedMeta = Effect.fn('core.history.storedMeta')(function* (home: string, cwd: string, sessionId: string) {
  const [realHome, realCwd] = yield* Effect.all([resolveRealPath(home), resolveRealPath(cwd)], {concurrency: 2})
  const row = (yield* threadRows(stateDbPath(home), PROJECT_THREAD, [sessionId, realCwd])).at(0)
  return row ? yield* threadMeta(realHome, row) : null
})

type EventLine = {event: SpineEvent; offset: number}

function eventScanner(): (line: string, offset: number) => {line: EventLine; boundary: boolean; first: false} | null {
  const unanswered = new Set<string>()
  return (line, offset) => {
    const event = lineEvent(line)
    if (event === null) return null
    const boundary = event.kind === 'user' && event.text.trim() !== '' && unanswered.size === 0
    if (event.kind === 'output') unanswered.add(event.callId)
    if (event.kind === 'call') unanswered.delete(event.callId)
    return {line: {event, offset}, boundary, first: false}
  }
}

const ByteCursorSchema = z.string().regex(/^\d+$/).transform(Number)

const NO_PAGE: TranscriptPage = {messages: [], earlier: null}

const rolloutTail = Effect.fn('core.history.rolloutTail')(function* (
  path: string,
  cwd: string,
  sessionId: string,
  options: TranscriptTailOptions,
  end: number | null,
) {
  const found = yield* recordedCwd(path)
  if (found === null || !sameCwd(found, cwd)) return NO_PAGE
  return yield* tailLines({
    path,
    end,
    limit: options.limit,
    signal: options.signal,
    scan: eventScanner(),
    fold: (lines) =>
      lines.reduce((spine, line) => applyEvent(spine, line.event, line.offset), emptySpine(sessionId)).messages,
    cursor: (line) => String(line.offset),
  })
})

const transcriptTail = Effect.fn('core.history.transcriptTail')(function* (
  home: string,
  cwd: string,
  sessionId: string,
  options: TranscriptTailOptions,
) {
  const end = options.before === null ? null : ByteCursorSchema.safeParse(options.before)
  if (end?.success === false) return NO_PAGE
  const path = yield* rolloutPath(home, sessionId)
  if (path === null) return NO_PAGE
  return yield* rolloutTail(path, cwd, sessionId, options, end?.data ?? null).pipe(Effect.catch(whenMissing(NO_PAGE)))
})

export function codexHistory(home: string): HarnessHistory {
  return defineHistory({
    messages: (cwd, sessionId, options) => transcriptMessages(home, cwd, sessionId, options),
    tail: (cwd, sessionId, options) => transcriptTail(home, cwd, sessionId, options),
    withinProject: (cwd, sessionId) => rolloutWithinProject(home, cwd, sessionId),
    contextTokens: contextTokensFromLine,
    list: (scope, page) => listSessions(home, scope, page),
    meta: (cwd, sessionId) => storedMeta(home, cwd, sessionId),
  })
}
