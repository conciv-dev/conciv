import {z} from 'zod'
import {ChatEventType, type ChatEvent} from '@conciv/types/chat-event-types'
import {toModelMessages, type ChatMessage} from '@conciv/types/chat-message-types'
import type {ChatStores} from './ai.js'
import {Effect} from 'effect'
import type {EvlogError} from 'evlog'
import {engineErrors, causeFrom} from '@conciv/errors'
import {anchorKey, TRANSCRIPT_NAMESPACE} from './db/run-schema.js'
import {readRun, sameTurn} from './ai/reply.js'
import type {HarnessSessionId, SessionId} from '@conciv/types/chat-types'
import type {HarnessAdapter} from '@conciv/harness'
import {Log} from '@internal/log'

const MCP_PREFIX = /^mcp__.+?__/

const OPENCODE_TOOL_PREFIX = /^tanstack_/

export function toolNameNormalizer(registered: ReadonlySet<string>): (name: string) => string {
  return (name) => {
    if (registered.has(name)) return name
    const bare = name.replace(MCP_PREFIX, '').replace(OPENCODE_TOOL_PREFIX, '')
    return registered.has(bare) ? bare : name
  }
}

export function normalizedChunk(chunk: ChatEvent, normalize: (name: string) => string): ChatEvent {
  if (chunk.type !== ChatEventType.TOOL_CALL_START) return chunk
  const name = normalize(chunk.toolCallName)
  return name === chunk.toolCallName ? chunk : {...chunk, toolCallName: name}
}

const ObservedMetadataSchema = z.looseObject({sandboxObserved: z.literal(true)})

const ImportedMetadataSchema = z.object({conciv: z.object({harnessId: z.string()})})

function readImportedHarness(message: ChatMessage): string | null {
  const parsed = ImportedMetadataSchema.safeParse(message.metadata)
  return parsed.success ? parsed.data.conciv.harnessId : null
}

export function messageHarnesses(
  messages: readonly ChatMessage[],
  runHarness: Readonly<Record<string, string>>,
): Record<string, string> {
  return Object.fromEntries(
    messages.flatMap((message): [string, string][] => {
      if (message.role !== 'assistant') return []
      const run = readRun(message)
      const harnessId = (run === null ? undefined : runHarness[run]) ?? readImportedHarness(message)
      return harnessId === null ? [] : [[message.id, harnessId]]
    }),
  )
}

function stampedImport(message: ChatMessage, harnessId: string): ChatMessage {
  if (message.role !== 'assistant') return message
  return {...message, metadata: {...message.metadata, conciv: {harnessId}}}
}

type ToolCallPart = Extract<ChatMessage['parts'][number], {type: 'tool-call'}>

function normalizeCard(part: ToolCallPart, normalize: (name: string) => string): ToolCallPart {
  const named = {...part, name: normalize(part.name)}
  const metadata = ObservedMetadataSchema.safeParse('metadata' in part ? part.metadata : null)
  if (!metadata.success) return named
  const {sandboxObserved: _observed, ...shown} = metadata.data
  const card = {...named, metadata: shown}
  return card
}

export function normalizedMessages(messages: ChatMessage[], normalize: (name: string) => string): ChatMessage[] {
  const rejoined = messages.reduce<ChatMessage[]>((joined, message) => {
    const previous = joined.at(-1)
    if (previous === undefined || !sameTurn(previous, message)) return [...joined, message]
    return [...joined.slice(0, -1), {...previous, parts: [...previous.parts, ...message.parts]}]
  }, [])
  return rejoined.map((message) => ({
    ...message,
    parts: message.parts.map((part) => (part.type === 'tool-call' ? normalizeCard(part, normalize) : part)),
  }))
}

const AnchorSchema = z.object({nativeId: z.string().nullable()}).nullable().catch(null)

export type TranscriptSource = {
  harnessFor: (sessionId: SessionId) => Effect.Effect<HarnessAdapter, EvlogError>
  stores: ChatStores
  toolNames: (sessionId: SessionId) => Effect.Effect<ReadonlySet<string>, EvlogError>
  native: (
    sessionId: SessionId,
  ) => Effect.Effect<{nativeId: HarnessSessionId; cwd: string; harnessKind: string} | null, EvlogError>
}

export type TranscriptImporter = {
  sync: (sessionId: SessionId) => Effect.Effect<void, EvlogError>
  settle: (sessionId: SessionId) => Effect.Effect<void, EvlogError>
}

export function createTranscriptImporter(source: TranscriptSource): TranscriptImporter {
  const {stores} = source
  const read = Effect.fn('Transcript.readNative')(function* (sessionId: SessionId) {
    const harness = yield* source.harnessFor(sessionId)
    const history = harness.history
    const native = yield* source.native(sessionId)
    if (!harness.capabilities.transcriptHistory || history === undefined || native?.harnessKind !== harness.id) {
      return null
    }
    yield* Effect.annotateCurrentSpan({'conciv.session.id': sessionId, 'conciv.harness.id': harness.id})
    return yield* Effect.tryPromise({
      try: () => history.messages(native.cwd, native.nativeId),
      catch: (cause) => engineErrors.TRANSCRIPT_READ_FAILED({step: 'load the native transcript', ...causeFrom(cause)}),
    }).pipe(
      Effect.catch((cause) =>
        Log.error('[chat] reading the transcript of a native session failed', {nativeId: native.nativeId, cause}).pipe(
          Effect.as(null),
        ),
      ),
    )
  })
  const advance = Effect.fn('Transcript.advance')(function* (sessionId: SessionId, transcript: ChatMessage[]) {
    const tail = transcript.at(-1)
    if (tail !== undefined)
      yield* stores.metadata.write(TRANSCRIPT_NAMESPACE, anchorKey(sessionId), {nativeId: tail.id})
  })
  const settle = Effect.fn('Transcript.settle')(function* (sessionId: SessionId) {
    const transcript = yield* read(sessionId)
    if (transcript !== null) yield* advance(sessionId, transcript)
  })
  const sync = Effect.fn('Transcript.sync')(function* (sessionId: SessionId) {
    yield* Effect.annotateCurrentSpan({'conciv.session.id': sessionId})
    const transcript = yield* read(sessionId)
    if (transcript === null) return
    const anchor = AnchorSchema.parse(yield* stores.metadata.read(TRANSCRIPT_NAMESPACE, anchorKey(sessionId)))
    const anchored = anchor === null ? -1 : transcript.findIndex((message) => message.id === anchor.nativeId)
    const fresh = anchor !== null && anchored === -1 ? [] : transcript.slice(anchored + 1)
    const normalize = toolNameNormalizer(yield* source.toolNames(sessionId))
    const stored = yield* stores.messages.wholeThread(sessionId)
    const known = new Set(stored.flatMap((message) => ('id' in message && message.id ? [message.id] : [])))
    const harnessId = (yield* source.harnessFor(sessionId)).id
    const novel = normalizedMessages(fresh, normalize)
      .filter((message) => !known.has(message.id))
      .map((message) => stampedImport(message, harnessId))
    if (novel.length > 0) yield* stores.messages.persistThread(sessionId, [...stored, ...toModelMessages(novel)])
    yield* advance(sessionId, transcript)
  })
  return {sync, settle}
}
