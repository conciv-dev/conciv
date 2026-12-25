import {Effect} from 'effect'
import {defineHistory} from '../_shared/history.js'
import {FileSystem, Option, Stream} from 'effect'
import {homedir} from 'node:os'
import {join, resolve} from 'node:path'
import {z} from 'zod'
import {HarnessSessionId} from '@conciv/types/chat-types'
import type {ChatPart, ChatMessage} from '@conciv/types/chat-message-types'
import type {
  HarnessHistory,
  HarnessListPage,
  HarnessListScope,
  TranscriptPage,
  TranscriptTailOptions,
} from '@conciv/types/harness-types'
import {parseJsonOrNull} from '../init/json.js'
import {containedPath} from '../_shared/contained-path.js'
import {whenMissing} from '../_shared/when-missing.js'
import {foldJsonlFileEffect} from '../_shared/fold-jsonl-file.js'
import {tailLines} from '../_shared/tail-lines.js'
import {pageAfter} from '../page.js'

type TranscriptStamp = {updatedAt: number; sizeBytes: number}

const transcriptPage = Effect.fn('core.history.transcriptPage')(function* (
  dirs: string[],
  page: HarnessListPage,
  parseId: (name: string) => HarnessSessionId | null,
  readMeta: (id: HarnessSessionId, path: string, stamp: TranscriptStamp) => ReturnType<typeof sessionMeta>,
) {
  const stamped = yield* Effect.forEach(dirs, (dir) => stampedFiles(dir, parseId), {concurrency: 'unbounded'})
  const files = stamped.flat()
  const paged = pageAfter(files, page, (file) => ({updatedAt: file.updatedAt, id: file.id}))
  const read = yield* Effect.forEach(paged.items, (file) => readMeta(file.id, join(file.dir, file.name), file), {
    concurrency: 'unbounded',
  })
  return {sessions: read.filter((meta) => meta !== null), next: paged.next}
})

const stampedFiles = Effect.fn('core.history.stampedFiles')(function* (
  dir: string,
  parseId: (name: string) => HarnessSessionId | null,
) {
  const names = yield* (yield* FileSystem.FileSystem).readDirectory(dir).pipe(Effect.catch(whenMissing<string[]>([])))
  const stamped = yield* Effect.forEach(names, (name) => stampedFile(dir, name, parseId), {concurrency: 'unbounded'})
  return stamped.filter((file) => file !== null)
})

const stampedFile = Effect.fn('core.history.stampedFile')(function* (
  dir: string,
  name: string,
  parseId: (name: string) => HarnessSessionId | null,
) {
  const id = parseId(name)
  if (id === null || (yield* containedPath(dir, join(dir, name))) === null) return null
  const info = yield* (yield* FileSystem.FileSystem).stat(join(dir, name)).pipe(Effect.catch(whenMissing(null)))
  return info === null
    ? null
    : {dir, name, id, updatedAt: Option.getOrUndefined(info.mtime)?.getTime() ?? 0, sizeBytes: Number(info.size)}
})

const MAX_TITLE = 80
const TAIL_BYTES = 65_536

export function encodeSessionDir(cwd: string): string {
  return `--${resolve(cwd)
    .replace(/^[/\\]/, '')
    .replace(/[/\\:]/g, '-')}--`
}

export function piSessionsRoot(agentDir: string | undefined): string {
  return join(agentDir || join(homedir(), '.pi', 'agent'), 'sessions')
}

export function sessionsDir(root: string, cwd: string): string {
  return join(root, encodeSessionDir(cwd))
}

const EntrySchema = z
  .object({type: z.string(), id: z.string(), parentId: z.string().nullish(), message: z.unknown().optional()})
  .loose()
const HeaderSchema = z
  .object({type: z.literal('session'), id: z.string(), timestamp: z.string().optional(), cwd: z.string().optional()})
  .loose()
const SessionInfoSchema = z.object({type: z.literal('session_info'), name: z.string()}).loose()

type Entry = z.infer<typeof EntrySchema>

export function activePath(entries: Entry[]): Entry[] {
  const byId = new Map(entries.map((entry) => [entry.id, entry]))
  const chain: Entry[] = []
  const seen = new Set<string>()
  let cursor = entries.findLast((entry) => entry.type === 'message')
  while (cursor && !seen.has(cursor.id)) {
    seen.add(cursor.id)
    chain.push(cursor)
    cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined
  }
  return chain.toReversed()
}

const TextContentSchema = z.object({type: z.literal('text'), text: z.string()})
const ThinkingContentSchema = z.object({type: z.literal('thinking'), thinking: z.string()})
const ToolCallContentSchema = z.object({
  type: z.literal('toolCall'),
  id: z.string(),
  name: z.string(),
  arguments: z.unknown().optional(),
})

const UserMessageSchema = z
  .object({role: z.literal('user'), content: z.union([z.string(), z.array(z.unknown())])})
  .loose()
const AssistantMessageSchema = z.object({role: z.literal('assistant'), content: z.array(z.unknown())}).loose()
const ToolResultMessageSchema = z
  .object({
    role: z.literal('toolResult'),
    toolCallId: z.string(),
    content: z.union([z.string(), z.array(z.unknown())]).optional(),
    isError: z.boolean().optional(),
  })
  .loose()

function blockText(blocks: unknown): string {
  if (typeof blocks === 'string') return blocks
  if (!Array.isArray(blocks)) return ''
  return blocks
    .flatMap((block) => {
      const text = TextContentSchema.safeParse(block)
      return text.success ? [text.data.text] : []
    })
    .join('\n')
}

function partsFrom(content: unknown): ChatPart[] {
  if (typeof content === 'string') return content ? [{type: 'text', content}] : []
  if (!Array.isArray(content)) return []
  return content.flatMap<ChatPart>((block) => {
    const text = TextContentSchema.safeParse(block)
    if (text.success) return text.data.text ? [{type: 'text', content: text.data.text}] : []
    const thinking = ThinkingContentSchema.safeParse(block)
    if (thinking.success) return [{type: 'thinking', content: thinking.data.thinking}]
    const call = ToolCallContentSchema.safeParse(block)
    if (call.success) {
      return [
        {
          type: 'tool-call',
          id: call.data.id,
          name: call.data.name,
          arguments: JSON.stringify(call.data.arguments ?? {}),
          state: 'input-complete',
        },
      ]
    }
    return []
  })
}

function spokenMessage(raw: unknown): {role: 'user' | 'assistant'; parts: ChatPart[]} | null {
  const user = UserMessageSchema.safeParse(raw)
  if (user.success) return {role: 'user', parts: partsFrom(user.data.content)}
  const assistant = AssistantMessageSchema.safeParse(raw)
  if (assistant.success) return {role: 'assistant', parts: partsFrom(assistant.data.content)}
  return null
}

function toolResultPart(raw: unknown): ChatPart | null {
  const result = ToolResultMessageSchema.safeParse(raw)
  if (!result.success) return null
  return {
    type: 'tool-result',
    toolCallId: result.data.toolCallId,
    content: blockText(result.data.content),
    state: result.data.isError ? 'error' : 'complete',
  }
}

type PiFold = {entries: Entry[]}

function emptyFold(): PiFold {
  return {entries: []}
}

function foldLine(state: PiFold, line: string): PiFold {
  const trimmed = line.trim()
  if (!trimmed) return state
  const record = parseJsonOrNull(trimmed)
  if (record === null) return state
  const parsed = EntrySchema.safeParse(record)
  if (parsed.success) state.entries.push(parsed.data)
  return state
}

function collectMessages(entries: Entry[]): ChatMessage[] {
  return pathMessages(activePath(entries))
}

function pathMessages(path: Entry[]): ChatMessage[] {
  const out: ChatMessage[] = []
  const idState = {n: 0}
  const append = (role: 'user' | 'assistant', parts: ChatPart[], nativeId: string | undefined): void => {
    idState.n += 1
    out.push({id: nativeId ?? `h${idState.n}`, role, parts})
  }

  for (const entry of path) {
    const spoken = spokenMessage(entry.message)
    if (spoken) {
      if (spoken.parts.length > 0) append(spoken.role, spoken.parts, entry.id)
      continue
    }
    const part = toolResultPart(entry.message)
    if (!part) continue
    const owner = out.findLast((message) => message.role === 'assistant')
    if (owner) owner.parts.push(part)
    else append('assistant', [part], entry.id)
  }
  return out
}

function condense(value: string, max: number): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, max)
}

function sessionIdToken(fileName: string): string {
  const stem = fileName.replace(/\.jsonl$/, '')
  const separator = stem.indexOf('_')
  return separator === -1 ? stem : stem.slice(separator + 1)
}

const transcriptPath = Effect.fn('core.history.transcriptPath')(function* (
  root: string,
  cwd: string,
  sessionId: string,
) {
  const dir = sessionsDir(root, cwd)
  const suffix = `_${sessionId}.jsonl`
  const names = yield* (yield* FileSystem.FileSystem).readDirectory(dir).pipe(Effect.catch(whenMissing<string[]>([])))
  return join(dir, names.find((name) => name.endsWith(suffix)) ?? `${sessionId}.jsonl`)
})

const containedTranscript = Effect.fn('core.history.containedTranscript')(function* (
  root: string,
  cwd: string,
  sessionId: string,
) {
  return yield* containedPath(sessionsDir(root, cwd), yield* transcriptPath(root, cwd, sessionId))
})

const transcriptMessages = Effect.fn('core.history.transcriptMessages')(function* (
  root: string,
  cwd: string,
  sessionId: string,
  options: {signal?: AbortSignal} = {},
) {
  const path = yield* containedTranscript(root, cwd, sessionId)
  if (path === null) return []
  const folded = yield* foldJsonlFileEffect(path, emptyFold(), foldLine, options).pipe(Effect.catch(whenMissing(null)))
  return folded === null ? [] : collectMessages(folded.entries)
})

function startedAt(timestamp: string | undefined): number | undefined {
  const parsed = timestamp ? Date.parse(timestamp) : NaN
  return Number.isNaN(parsed) ? undefined : parsed
}

type MetaHead = {cwd: string | null; createdAt: number | undefined; name: string | null; firstUser: string | null}

const sessionMeta = Effect.fn('core.history.sessionMeta')(function* (
  id: HarnessSessionId,
  path: string,
  stamp: TranscriptStamp,
  projectCwd: string | null,
) {
  const head = yield* metaHead(path).pipe(Effect.catch(whenMissing(null)))
  const cwd = head?.cwd ?? projectCwd
  if (head === null || cwd === null) return null
  const name = (yield* tailName(path, stamp.sizeBytes)) ?? head.name
  return {
    id,
    cwd,
    derivedTitle: condense(name ?? head.firstUser ?? '', MAX_TITLE),
    updatedAt: stamp.updatedAt,
    sizeBytes: stamp.sizeBytes,
    createdAt: head.createdAt,
  }
})

const metaHead = Effect.fn('core.history.metaHead')(function* (path: string) {
  const fs = yield* FileSystem.FileSystem
  const head: MetaHead = {cwd: null, createdAt: undefined, name: null, firstUser: null}
  yield* fs.stream(path).pipe(
    Stream.decodeText(),
    Stream.splitLines,
    Stream.runForEachWhile((line) => {
      const record = parseJsonOrNull(line.trim())
      const header = HeaderSchema.safeParse(record)
      if (header.success) {
        head.cwd = header.data.cwd ?? null
        head.createdAt = startedAt(header.data.timestamp)
      }
      const info = SessionInfoSchema.safeParse(record)
      if (info.success) head.name = info.data.name
      head.firstUser = readFirstUser(record)
      return Effect.succeed(head.firstUser === null)
    }),
  )
  return head
})

function readFirstUser(record: unknown): string | null {
  const entry = EntrySchema.safeParse(record)
  if (!entry.success || entry.data.type !== 'message') return null
  const spoken = spokenMessage(entry.data.message)
  if (spoken === null || spoken.role !== 'user') return null
  const text = spoken.parts.find((part) => part.type === 'text')
  return text !== undefined && text.type === 'text' ? text.content : null
}

const tailName = Effect.fn('core.history.tailName')(function* (path: string, sizeBytes: number) {
  if (sizeBytes === 0) return null
  const length = Math.min(sizeBytes, TAIL_BYTES)
  const handle = yield* (yield* FileSystem.FileSystem).open(path)
  const buffer = Buffer.alloc(length)
  const bytesRead = yield* handle.read(buffer, {position: BigInt(sizeBytes - length)})
  const names = buffer
    .toString('utf8', 0, bytesRead)
    .split('\n')
    .filter((line) => line.includes('"session_info"'))
    .flatMap((line) => {
      const info = SessionInfoSchema.safeParse(parseJsonOrNull(line.trim()))
      return info.success ? [info.data.name] : []
    })
  return names.at(-1) ?? null
}, Effect.scoped)

const listSessions = Effect.fn('core.history.listSessions')(function* (
  root: string,
  scope: HarnessListScope,
  page: HarnessListPage,
) {
  const projectCwd = 'cwd' in scope ? scope.cwd : null
  const dirs = projectCwd === null ? yield* projectDirs(root) : [sessionsDir(root, projectCwd)]
  return yield* transcriptPage(dirs, page, transcriptId, (id, path, stamp) => sessionMeta(id, path, stamp, projectCwd))
})

const projectDirs = Effect.fn('core.history.projectDirs')(function* (root: string) {
  const fs = yield* FileSystem.FileSystem
  const entries = yield* fs
    .readDirectoryEntries(root)
    .pipe(Effect.catch(whenMissing<readonly FileSystem.DirectoryEntry[]>([])))
  const contained = yield* Effect.forEach(
    entries.filter((entry) => entry.type === 'Directory'),
    (entry) => containedPath(root, join(root, entry.name)),
    {concurrency: 'unbounded'},
  )
  return contained.filter((dir) => dir !== null)
})

function transcriptId(name: string): HarnessSessionId | null {
  if (!name.endsWith('.jsonl')) return null
  const parsed = HarnessSessionId.safeParse(sessionIdToken(name))
  return parsed.success ? parsed.data : null
}

const storedMeta = Effect.fn('core.history.storedMeta')(function* (
  root: string,
  cwd: string,
  sessionId: HarnessSessionId,
) {
  const path = yield* containedTranscript(root, cwd, sessionId)
  if (path === null) return null
  const info = yield* (yield* FileSystem.FileSystem).stat(path).pipe(Effect.catch(whenMissing(null)))
  if (!info) return null
  return yield* sessionMeta(
    sessionId,
    path,
    {updatedAt: Option.getOrUndefined(info.mtime)?.getTime() ?? 0, sizeBytes: Number(info.size)},
    cwd,
  )
})

function parseEntry(line: string): Entry | null {
  const parsed = EntrySchema.safeParse(parseJsonOrNull(line.trim()))
  return parsed.success ? parsed.data : null
}

function onChain(entry: Entry, wanted: string | null): boolean {
  return wanted === null ? entry.type === 'message' : entry.id === wanted
}

function chainRole(entry: Entry): 'user' | 'assistant' | 'result' | null {
  const spoken = spokenMessage(entry.message)
  if (spoken !== null) return spoken.parts.length > 0 ? spoken.role : null
  return toolResultPart(entry.message) === null ? null : 'result'
}

function chainScanner(
  wanted: string | null,
): (line: string) => {line: Entry; boundary: boolean; first: boolean} | null {
  const chain = {wanted, orphanResults: false}
  return (line) => {
    const entry = parseEntry(line)
    if (entry === null || !onChain(entry, chain.wanted)) return null
    chain.wanted = entry.parentId || null
    const role = chainRole(entry)
    const boundary = role === 'user' && !chain.orphanResults
    if (role === 'assistant') chain.orphanResults = false
    if (role === 'result') chain.orphanResults = true
    return {line: entry, boundary, first: chain.wanted === null}
  }
}

const ChainCursorSchema = z
  .string()
  .regex(/^\d+:.+$/)
  .transform((cursor) => {
    const separator = cursor.indexOf(':')
    return {end: Number(cursor.slice(0, separator)), wanted: cursor.slice(separator + 1)}
  })

const transcriptTail = Effect.fn('core.history.transcriptTail')(function* (
  root: string,
  cwd: string,
  sessionId: string,
  options: TranscriptTailOptions,
) {
  const empty: TranscriptPage = {messages: [], earlier: null}
  const cursor = options.before === null ? null : ChainCursorSchema.safeParse(options.before)
  if (cursor?.success === false) return empty
  const path = yield* containedTranscript(root, cwd, sessionId)
  if (path === null) return empty
  const page = tailLines({
    path,
    end: cursor?.data.end ?? null,
    limit: options.limit,
    signal: options.signal,
    scan: chainScanner(cursor?.data.wanted ?? null),
    fold: pathMessages,
    cursor: (entry, offset) => `${offset}:${entry.parentId}`,
  })
  return yield* page.pipe(Effect.catch(whenMissing(empty)))
})

export function piHistory(root: string): HarnessHistory {
  return defineHistory({
    messages: (cwd, sessionId, options) => transcriptMessages(root, cwd, sessionId, options),
    tail: (cwd, sessionId, options) => transcriptTail(root, cwd, sessionId, options),
    transcriptPath: (cwd, sessionId) => transcriptPath(root, cwd, sessionId),
    transcriptRoot: (cwd) => Effect.succeed(sessionsDir(root, cwd)),
    list: (scope, page) => listSessions(root, scope, page),
    meta: (cwd, sessionId) => storedMeta(root, cwd, sessionId),
  })
}
