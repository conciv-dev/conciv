import type {Log} from 'evlog'
import {z} from 'zod'
import {attempt, isEqual} from 'es-toolkit'
import type {Accessor} from 'solid-js'
import {createStore, unwrap} from 'solid-js/store'
import {makeEventListener} from '@solid-primitives/event-listener'
import {ORPCError} from '@orpc/client'
import type {EngineClient} from '@conciv/client'
import type {DraftRow} from '@conciv/protocol'
import {DraftItemSchema, type DraftItem} from '@conciv/types/chat-types'
import type {AttachmentState, ComposerDraft} from '@conciv/ui-kit-chat'
import {encodeAttachments} from '@conciv/ui-kit-chat/draft-storage'
import type {DraftStore} from '../runtime/persistence/drafts.js'
import {
  dropLeavingCopy,
  keepLeavingCopy,
  readLeavingCopy,
  settleLeavingCopy,
} from '../runtime/persistence/leaving-copy.js'
import {decodeNotes, durableNote, noteValue} from '../composer/note-schema.js'

type Selection = {start: number; end: number}

export type Draft = ComposerDraft & {selection: Selection}

type DraftUpdate = (current: Draft) => Draft

type DraftSaveStatus = 'saved' | 'local-only' | 'failed'

export type SessionDraft = {
  value: Accessor<Draft>
  ready: Accessor<boolean>
  set: (next: Draft | DraftUpdate) => void
  status: Accessor<DraftSaveStatus>
  retry: () => void
}

export type DraftQueue = {tail: Promise<void>; pushed: string | undefined; held: boolean; stamp: number}

type DraftQueueDeps = {
  store: DraftStore | null
  rpc: EngineClient
  callDeadlineMs: number
  locked: Accessor<boolean>
  deleted: (sessionId: string) => boolean
  log: Log
  enqueue: (queue: DraftQueue, step: (stale: () => boolean) => Promise<void>) => Promise<void>
}

export type OpenedDraft = {
  state: SessionDraft
  keep: (update: DraftUpdate) => Promise<boolean>
  reset: () => void
}

export function clampSelection(offsets: Selection | null, text: string): Selection {
  if (!offsets) return {start: text.length, end: text.length}
  return {start: Math.min(offsets.start, text.length), end: Math.min(offsets.end, text.length)}
}

const LocalAttachmentSchema = z.object({
  id: z.string(),
  type: z.string(),
  name: z.string(),
  contentType: z.string().optional(),
  blob: z.object({id: z.string()}).optional(),
})

const LocalDraftSchema = z.object({
  text: z.string(),
  selectionStart: z.number(),
  selectionEnd: z.number(),
  attachments: z.array(LocalAttachmentSchema),
  items: z.array(DraftItemSchema).default([]),
  writtenAt: z.number().default(0),
})

type LocalAttachment = z.infer<typeof LocalAttachmentSchema>

type LocalDraft = z.infer<typeof LocalDraftSchema>

function parseLocalDraft(raw: string | null, log: Log): LocalDraft | null {
  if (raw === null) return null
  const [, json] = attempt((): unknown => JSON.parse(raw))
  const parsed = LocalDraftSchema.safeParse(json)
  if (parsed.success) return parsed.data
  log.error({message: 'the local draft is not a draft, read as absent', action: 'drafts', error: parsed.error})
  return null
}

async function readLocalDraft(
  drafts: DraftStore,
  sessionId: string,
): Promise<{stored: LocalDraft; save: boolean} | null> {
  const stored = await drafts.getItem(sessionId).then(
    (raw) => parseLocalDraft(raw, drafts.log),
    (error: unknown) => {
      drafts.log.error({message: 'could not read the local draft', action: 'drafts', sessionId, error})
      return null
    },
  )
  const copy = readLeavingCopy(sessionId, LocalDraftSchema, drafts.log)
  if (copy && (!stored || copy.stamp > stored.writtenAt)) return {stored: copy.draft, save: true}
  if (copy) dropLeavingCopy(sessionId, drafts.log)
  return stored && {stored, save: false}
}

async function readLocalFile(drafts: DraftStore, attachment: LocalAttachment): Promise<AttachmentState[]> {
  const blob = attachment.blob
  if (!blob) return []
  const url = await drafts.resolveBlobUrl(blob)
  if (!url) {
    drafts.log.error({
      message: 'the local draft has no bytes for an attachment',
      action: 'drafts',
      name: attachment.name,
    })
    return []
  }
  const bytes = await fetch(url).then((response) => response.blob())
  return [
    {
      id: attachment.id,
      type: attachment.type,
      name: attachment.name,
      contentType: attachment.contentType,
      blob: {id: blob.id, url},
      file: new File([bytes], attachment.name, {type: attachment.contentType ?? bytes.type}),
      status: {type: 'requires-action', reason: 'composer-send'},
    },
  ]
}

function readLocalFiles(drafts: DraftStore, attachment: LocalAttachment): Promise<AttachmentState[]> {
  return readLocalFile(drafts, attachment).catch((error: unknown) => {
    drafts.log.error({
      message: 'could not read an attachment from the local draft',
      action: 'drafts',
      name: attachment.name,
      error,
    })
    return []
  })
}

async function readKeptFiles(drafts: DraftStore, stored: LocalDraft): Promise<AttachmentState[]> {
  return (await Promise.all(stored.attachments.map((attachment) => readLocalFiles(drafts, attachment)))).flat()
}

const MAX_INLINE_BYTES = 20 * 1024 * 1024

async function keepImage(drafts: DraftStore, attachment: AttachmentState): Promise<AttachmentState> {
  const file = attachment.file
  if (!file || attachment.blob) return attachment
  if (file.size > MAX_INLINE_BYTES) {
    drafts.log.warn({
      message: 'the file is over the inline limit, so the local draft keeps no copy of it',
      limitBytes: MAX_INLINE_BYTES,
      action: 'drafts',
      name: file.name,
    })
    return attachment
  }
  return drafts.putBlob(file).then(
    (blob) => ({...attachment, blob}),
    (error: unknown) => {
      drafts.log.error({
        message: 'could not keep the attached image in the local draft store',
        action: 'drafts',
        name: file.name,
        error,
      })
      return attachment
    },
  )
}

function localAttachment(attachment: AttachmentState): LocalAttachment {
  const kept = {id: attachment.id, type: attachment.type, name: attachment.name, contentType: attachment.contentType}
  return attachment.blob ? {...kept, blob: {id: attachment.blob.id}} : kept
}

type RowContent = Omit<DraftRow, 'sessionId' | 'updatedAt'>

function pushedKey(content: RowContent): string {
  const {text, selectionStart, selectionEnd, items, attachments} = content
  return JSON.stringify([text, selectionStart, selectionEnd, items, attachments.map((attachment) => attachment.id)])
}

const ClaimsNoteSchema = z.object({type: z.literal('note')})

function durableItems(items: readonly DraftItem[]): DraftItem[] {
  const notes = new Map(decodeNotes(items).map((entry) => [entry.key, entry]))

  return items.flatMap((item) => {
    const note = notes.get(item.key)

    if (note) return [{key: item.key, value: noteValue(durableNote(note.note))}]

    return ClaimsNoteSchema.safeParse(item.value).success ? [] : [item]
  })
}

export function sameDraft(draft: Draft, other: Draft): boolean {
  return (
    draft.draft === other.draft &&
    draft.quote === other.quote &&
    draft.attachments.length === other.attachments.length &&
    draft.attachments.every((attachment, at) => attachment === other.attachments[at]) &&
    isEqual(draft.items, other.items)
  )
}

export function emptyDraft(): Draft {
  return {draft: '', attachments: [], quote: null, items: [], selection: {start: 0, end: 0}}
}

function rowContent(draft: Draft, attachments: DraftRow['attachments']): RowContent {
  return {
    text: draft.draft,
    selectionStart: draft.selection.start,
    selectionEnd: draft.selection.end,
    attachments,
    items: draft.items,
  }
}

function localDocument(draft: Draft, writtenAt: number): LocalDraft {
  return {
    text: draft.draft,
    selectionStart: draft.selection.start,
    selectionEnd: draft.selection.end,
    attachments: draft.attachments.map(localAttachment),
    items: draft.items,
    writtenAt,
  }
}

function rowAttachment(attachment: DraftRow['attachments'][number], log: Log): AttachmentState[] {
  try {
    const bytes = Uint8Array.from(atob(attachment.data), (character) => character.charCodeAt(0))
    return [
      {
        id: attachment.id,
        type: attachment.type,
        name: attachment.name,
        contentType: attachment.contentType,
        file: new File([bytes], attachment.name, {type: attachment.contentType}),
        status: {type: 'requires-action', reason: 'composer-send'},
      },
    ]
  } catch (error) {
    log.error({
      message: 'the saved draft has an attachment that is not base64, dropped',
      action: 'drafts',
      name: attachment.name,
      error,
    })
    return []
  }
}

function rowDraft(row: DraftRow, log: Log): Draft {
  return {
    draft: row.text,
    attachments: row.attachments.flatMap((attachment) => rowAttachment(attachment, log)),
    quote: null,
    items: durableItems(row.items),
    selection: clampSelection({start: row.selectionStart, end: row.selectionEnd}, row.text),
  }
}

function storedDraft(stored: LocalDraft, kept: AttachmentState[]): Draft {
  return {
    draft: stored.text,
    attachments: kept,
    quote: null,
    items: durableItems(stored.items),
    selection: clampSelection({start: stored.selectionStart, end: stored.selectionEnd}, stored.text),
  }
}

type LoadedDraft = {draft: Draft; save: boolean}

const ENGINE_READ_FAILED = 'failed'

function answeredWithin<T>(deadlineMs: number, call: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const signal = AbortSignal.timeout(deadlineMs)
  const unanswered = new Promise<never>((_, reject) =>
    signal.addEventListener('abort', () => reject(signal.reason), {once: true}),
  )
  return Promise.race([call(signal), unanswered])
}

function readEngineRow(input: {sessionId: string; deps: DraftQueueDeps}): Promise<DraftRow | null | 'failed'> {
  const {sessionId, deps} = input
  return answeredWithin(deps.callDeadlineMs, (signal) => deps.rpc.drafts.get({sessionId}, {signal})).catch(
    (error: unknown) => {
      deps.log.error({
        message: 'could not read the saved draft, the draft starts empty',
        action: 'drafts',
        sessionId,
        error,
      })
      return ENGINE_READ_FAILED
    },
  )
}

async function readLocal(drafts: DraftStore, sessionId: string): Promise<LoadedDraft | null> {
  const local = await readLocalDraft(drafts, sessionId)
  if (!local) return null
  return {draft: storedDraft(local.stored, await readKeptFiles(drafts, local.stored)), save: local.save}
}

async function loadDraft(input: {sessionId: string; queue: DraftQueue; deps: DraftQueueDeps}): Promise<LoadedDraft> {
  const {sessionId, queue, deps} = input
  const local = deps.store ? await readLocal(deps.store, sessionId) : null
  if (local && !queue.held) return local
  const row = await readEngineRow(input)
  queue.held = row === ENGINE_READ_FAILED ? queue.held || !local : false
  if (local) return local
  if (row === ENGINE_READ_FAILED || row === null) return {draft: emptyDraft(), save: false}
  const draft = rowDraft(row, deps.log)
  queue.pushed = pushedKey(rowContent(draft, row.attachments))
  return {draft, save: deps.store !== null}
}

function refusedByEngine(error: unknown): boolean {
  return error instanceof ORPCError && error.code === 'UNAUTHORIZED'
}

export function createSessionDraft(input: {sessionId: string; queue: DraftQueue; deps: DraftQueueDeps}): OpenedDraft {
  const {sessionId, queue, deps} = input
  const {store, locked, log} = deps
  const [view, setView] = createStore<{draft: Draft; ready: boolean; status: DraftSaveStatus}>({
    draft: emptyDraft(),
    ready: false,
    status: 'saved',
  })
  const edits = {asked: false, changed: 0, landed: 0, resets: 0}
  const snapshot = (): Draft => ({...unwrap(view).draft})
  const step = (run: (stale: () => boolean) => Promise<void>) => deps.enqueue(queue, run)
  const nextStamp = (): number => (queue.stamp = Math.max(Date.now(), queue.stamp + 1))
  const writeLocal = async (draft: Draft, writtenAt: number): Promise<boolean> => {
    if (!store) return false
    const attachments = await Promise.all(draft.attachments.map((attachment) => keepImage(store, attachment)))
    const kept = new Map(attachments.filter((attachment) => attachment.blob).map((held) => [held.id, held.blob]))
    setView('draft', 'attachments', (current) =>
      current.map((held) => {
        const blob = held.blob ? undefined : kept.get(held.id)
        return blob ? {...held, blob} : held
      }),
    )
    const lost = attachments.some(({file, blob}) => file && !blob && file.size <= MAX_INLINE_BYTES)
    const written = await store.setDocument(sessionId, localDocument({...draft, attachments}, writtenAt)).then(
      () => {
        settleLeavingCopy(sessionId, writtenAt, log)
        return true
      },
      (error: unknown) => {
        log.error({message: 'could not write the local draft', action: 'drafts', sessionId, error})
        return false
      },
    )
    return written && !lost
  }
  const push = async (draft: Draft, stale: () => boolean): Promise<boolean> => {
    if (queue.held) return false
    if (locked()) return true
    const content = rowContent(
      draft,
      await encodeAttachments(draft.attachments.filter((attachment) => attachment.file)),
    )
    const key = pushedKey(content)
    if (stale() || deps.deleted(sessionId) || key === queue.pushed) return true
    const row = {...content, sessionId, updatedAt: Date.now()}
    return answeredWithin(deps.callDeadlineMs, (signal) => deps.rpc.drafts.set(row, {signal})).then(
      () => {
        queue.pushed = key
        return true
      },
      (error: unknown) => {
        if (!refusedByEngine(error))
          log.error({message: 'could not save the draft', action: 'drafts', sessionId, error})
        queue.pushed = undefined
        return false
      },
    )
  }
  const save = async (stale: () => boolean): Promise<boolean> => {
    edits.asked = false
    if (locked()) return false
    const changed = edits.changed
    const draft = snapshot()
    const landed = await writeLocal(draft, nextStamp())
    if (landed) edits.landed = changed
    const pushed = landed || !store ? await push(draft, stale) : false
    setView('status', pushed ? 'saved' : landed ? 'local-only' : 'failed')
    return store ? landed : pushed
  }
  const askSave = (): void => {
    if (edits.asked) return
    edits.asked = true
    void step(async (stale) => void (await save(stale)))
  }
  const change = (next: Draft): boolean => {
    if (sameDraft(snapshot(), next)) return false
    setView('draft', next)
    edits.changed += 1
    return true
  }
  const keep = async (apply: DraftUpdate): Promise<boolean> => {
    const kept = {landed: false}
    await step(async (stale) => {
      if (locked()) return
      change(apply(snapshot()))
      kept.landed = await save(stale)
    })
    return kept.landed
  }
  void step(async (stale) => {
    const resets = edits.resets
    const loaded = await loadDraft(input)
    if (resets !== edits.resets) return
    setView({draft: loaded.draft, ready: true})
    if (!loaded.save) return
    edits.changed += 1
    await save(stale)
  })
  makeEventListener(window, 'pagehide', () => {
    if (!store || locked() || edits.landed === edits.changed) return
    const stamp = nextStamp()
    keepLeavingCopy(sessionId, {stamp, draft: localDocument(snapshot(), stamp)}, log)
    askSave()
  })
  return {
    state: {
      value: () => view.draft,
      ready: () => view.ready,
      set: (next) => {
        if (!unwrap(view).ready) return void keep(typeof next === 'function' ? next : () => next)
        if (typeof next === 'function') {
          if (!locked() && change(next(snapshot()))) askSave()
          return
        }
        queue.held = false
        if (change(next)) askSave()
      },
      status: () => view.status,
      retry: () => {
        queue.pushed = undefined
        if (!queue.held) return askSave()
        void step(async (stale) => {
          if ((await readEngineRow(input)) === ENGINE_READ_FAILED) return
          queue.held = false
          await save(stale)
        })
      },
    },
    keep,
    reset: () => {
      setView({draft: emptyDraft(), ready: true, status: 'saved'})
      edits.asked = false
      edits.landed = edits.changed
      edits.resets += 1
    },
  }
}
