import {z} from 'zod'
import type {Log} from 'evlog'
import {untrack} from 'solid-js'
import {widgetErrors} from '@conciv/errors'
import type {DraftRow} from '@conciv/protocol'
import {createStore, unwrap} from 'solid-js/store'
import {useEngine} from '../app/engine-provider.js'
import type {DraftSink} from './pane-attachments.js'
import {isCancelledError} from '@conciv/client/solid'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {useSessions} from '../app/sessions-provider.js'
import type {WebStorage} from '@internal/storage-history'
import {type Drafts, useDrafts} from '../app/drafts-provider.js'
import type {SelectionOffsets} from './composer-input-adapter.js'
import {encodeAttachments} from '@conciv/ui-kit-chat/draft-storage'
import {WS_RPC_PAYLOAD_BUDGET_BYTES} from '@conciv/types/rpc-types'
import {persistStore} from '@internal/frontend-app-api/persistence/persist'
import {decodeNotes, durableNote, noteValue} from '../composer/note-schema.js'
import type {BlobReference, DraftStore} from '../runtime/persistence/drafts.js'
import {differenceBy, intersectionBy, isEqual, keyBy, union, uniqBy} from 'es-toolkit'
import type {AttachmentState, ComposerDraft, ComposerDraftWriter} from '@conciv/ui-kit-chat'
import {type DraftItem, DraftItemSchema, ReasoningEffortSchema} from '@conciv/types/chat-types'
import {
  dropLeavingCopy,
  keepLeavingCopy,
  readLeavingCopy,
  settleLeavingCopy,
} from '../runtime/persistence/leaving-copy.js'

const PendingAttachmentSchema = z.object({
  id: z.string(),
  type: z.string(),
  name: z.string(),
  file: z.instanceof(File),
})

type PendingDraftAttachment = z.infer<typeof PendingAttachmentSchema>

type PaneDrafts = Drafts & {
  readonly lockedOut: () => boolean
  readonly sessionDeleted: (sessionId: string) => boolean
  readonly log: Log
}

export function usePaneDrafts(): PaneDrafts {
  return {
    ...useDrafts(),
    lockedOut: useEngine().connection.locked,
    sessionDeleted: useSessions().deleted,
    log: useLog(),
  }
}

type DraftReconcile = {kind: 'local'; saveToEngine: boolean} | {kind: 'engine'} | {kind: 'cleared'} | {kind: 'empty'}

function reconcileDraft<
  Local extends {syncedAt?: number | undefined; sent?: readonly number[] | undefined},
  Row extends {updatedAt: number},
>(local: Local | null, row: Row | null, same: (local: Local, row: Row) => boolean): DraftReconcile {
  if (!local) return row ? {kind: 'engine'} : {kind: 'empty'}
  if (!row) return local.syncedAt === undefined ? {kind: 'local', saveToEngine: true} : {kind: 'cleared'}
  if (row.updatedAt !== local.syncedAt && !local.sent?.includes(row.updatedAt)) return {kind: 'engine'}
  return {kind: 'local', saveToEngine: !same(local, row)}
}

const PersistedAttachmentSchema = z.object({
  id: z.string(),
  type: z.string(),
  name: z.string(),
  contentType: z.string(),
  data: z.string(),
})

const PersistedDraftSchema = z.object({
  text: z.string().catch(''),
  attachments: z.array(PersistedAttachmentSchema).catch([]),
  items: z.array(DraftItemSchema).catch([]),
})

type PersistedDraft = z.infer<typeof PersistedDraftSchema>

type RestoredDraft = {snapshot: WebStorage; selection: SelectionOffsets; attachments: AttachmentState[]}

type DraftApplyMode = 'fill' | 'merge' | 'replace'

type DraftApply = (restored: RestoredDraft, mode: DraftApplyMode) => void

export type PaneDraftStorage = {
  storage: WebStorage
  writer: ComposerDraftWriter | undefined
  noteSelection: (offsets: SelectionOffsets) => void
  restore: (apply: DraftApply, signal: AbortSignal) => Promise<void>
  retry: () => void
  keptHere: (draft: DraftContent) => boolean
  modelChoice: () => Pick<LocalDraft, 'model' | 'effort'>
  setModelChoice: (modelChoice: Pick<LocalDraft, 'model' | 'effort'>) => void
}

function parseDraft(raw: string): PersistedDraft | null {
  try {
    const parsed = PersistedDraftSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

function isCleared(draft: PersistedDraft): boolean {
  return draft.text === '' && draft.attachments.length === 0 && draft.items.length === 0
}

function clampSelection(offsets: SelectionOffsets | null, text: string): SelectionOffsets {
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
  syncedAt: z.number().optional(),
  sent: z.array(z.number()).default([]),
  model: z.string().optional(),
  effort: ReasoningEffortSchema.nullable().optional(),
})

type LocalAttachment = z.infer<typeof LocalAttachmentSchema>

type LocalDraft = z.infer<typeof LocalDraftSchema>

function parseLocalDraft(raw: string | null, log: Log): LocalDraft | null {
  if (raw === null) return null
  const parsed = LocalDraftSchema.safeParse(JSON.parse(raw))
  if (parsed.success) return parsed.data
  log.error({message: 'the local draft is not a draft, read as absent', action: 'drafts', error: parsed.error})
  return null
}

function newestStamp(draft: LocalDraft): number {
  return Math.max(draft.syncedAt ?? 0, ...draft.sent)
}

function preferLeavingCopy(sessionId: string, stored: LocalDraft | null, log: Log): LocalDraft | null {
  const copy = readLeavingCopy(sessionId, LocalDraftSchema, log)
  if (!copy) return stored
  if (!stored || (!sameContent(stored, copy.draft) && newestStamp(stored) < copy.stamp)) return copy.draft
  dropLeavingCopy(sessionId, log)
  return stored
}

function rowLocalDraft(row: DraftRow): LocalDraft {
  return {
    text: row.text,
    selectionStart: row.selectionStart,
    selectionEnd: row.selectionEnd,
    attachments: row.attachments.map(({id, type, name, contentType}) => ({id, type, name, contentType})),
    items: row.items,
    syncedAt: row.updatedAt,
    sent: [],
  }
}

function readLocalDraft(drafts: DraftStore, sessionId: string): Promise<LocalDraft | null> {
  return drafts
    .getItem(sessionId)
    .then((raw) => parseLocalDraft(raw, drafts.log))
    .catch((error: unknown) => {
      drafts.log.error({message: 'could not read the local draft', action: 'drafts', sessionId, error})
      return null
    })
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

const MAX_INLINE_BYTES = 20 * 1024 * 1024

const UNSENT = Promise.resolve(false)

const NoLocalHydration = {getItem: () => null, setItem: () => {}, removeItem: () => {}}

function localAttachment(attachment: AttachmentState): LocalAttachment {
  const kept = {id: attachment.id, type: attachment.type, name: attachment.name, contentType: attachment.contentType}
  return attachment.blob ? {...kept, blob: {id: attachment.blob.id}} : kept
}

type DraftRowContent = Pick<DraftRow, 'text' | 'selectionStart' | 'selectionEnd'> & {
  attachments: readonly {id: string}[]
  items: readonly DraftItem[]
}

function sameAsRow(draft: DraftRowContent, row: DraftRow | null | undefined): boolean {
  if (!row) return false
  return (
    row.text === draft.text &&
    row.selectionStart === draft.selectionStart &&
    row.selectionEnd === draft.selectionEnd &&
    isEqual(row.items, draft.items) &&
    isEqual(
      row.attachments.map((attachment) => attachment.id),
      draft.attachments.map((attachment) => attachment.id),
    )
  )
}

function sendableAttachments(
  draft: LocalDraft,
  filed: readonly {id: string}[],
  encoded: DraftRow['attachments'],
  row: DraftRow | null | undefined,
): DraftRow['attachments'] {
  const unfiled = differenceBy(draft.attachments, filed, (attachment) => attachment.id)
  const held = intersectionBy(row?.attachments ?? [], unfiled, (attachment) => attachment.id)
  const byId = keyBy([...held, ...encoded], (attachment) => attachment.id)
  return draft.attachments.flatMap((attachment) => byId[attachment.id] ?? [])
}

function withinSocketBudget(attachments: DraftRow['attachments']): {
  kept: DraftRow['attachments']
  dropped: readonly string[]
} {
  const kept: DraftRow['attachments'] = []
  const dropped: string[] = []
  let budget = WS_RPC_PAYLOAD_BUDGET_BYTES
  for (const attachment of attachments) {
    if (attachment.data.length > budget) {
      dropped.push(attachment.name)
      continue
    }
    budget -= attachment.data.length
    kept.push(attachment)
  }
  return {kept, dropped}
}

function logNotKept(paneDrafts: PaneDrafts, sessionId: string, dropped: readonly string[]): void {
  if (dropped.length === 0) return
  paneDrafts.log.warn({
    message: 'the engine copy of the draft could not keep every attachment',
    action: 'drafts',
    sessionId,
    names: dropped.join(', '),
  })
}

type DraftSendKind = 'feed' | 'retry'

type LocalDraftWriter = {
  writer: ComposerDraftWriter
  typed: () => DraftContent | null
  feed: () => void
  resend: () => void
  read: () => Promise<LocalDraft | null>
  kept: () => LocalDraft | null
  takeStored: (stored: LocalDraft) => void
  settle: (verdict: DraftReconcile, row: DraftRow | null, edited: boolean) => void
  modelChoice: PaneDraftStorage['modelChoice']
  setModelChoice: PaneDraftStorage['setModelChoice']
}

function makeLocalDraftWriter(
  paneDrafts: PaneDrafts,
  drafts: DraftStore,
  keep: DraftWriteChain,
  sessionId: string,
  selection: () => SelectionOffsets | null,
  sendable: () => boolean,
  notKept: (names: readonly string[]) => void,
): LocalDraftWriter {
  let told = ''
  const tellNotKept = (dropped: readonly string[]) => {
    const names = dropped.join(', ')
    if (names === told) return
    told = names
    if (dropped.length > 0) notKept(dropped)
  }
  const [document, setDocument] = createStore<{draft: LocalDraft | null; files: PendingDraftAttachment[]}>({
    draft: null,
    files: [],
  })
  const storedRead = readLocalDraft(drafts, sessionId).then((stored) =>
    preferLeavingCopy(sessionId, stored, drafts.log),
  )
  void storedRead.then((read) => {
    if (!read || !document.draft) return
    persisted.setStore(
      'draft',
      (draft) => draft && {...draft, syncedAt: read.syncedAt, sent: union(read.sent, draft.sent)},
    )
  })
  const writeDocument = () =>
    storedRead.then(() => {
      if (paneDrafts.lockedOut()) return
      const writtenAt = Date.now()
      return drafts
        .setDocument(sessionId, structuredClone(unwrap(document.draft)))
        .then(() => settleLeavingCopy(sessionId, writtenAt, drafts.log))
    })
  const writeLeaving = () => {
    if (document.draft && !paneDrafts.lockedOut()) keepLeavingCopy(sessionId, unwrap(document.draft), drafts.log)
    return writeDocument()
  }
  const send = (recorded: LocalDraft, attachments: DraftRow['attachments'], kind: DraftSendKind) => {
    const current = document.draft
    if (!current || !sameContent(current, recorded) || paneDrafts.sessionDeleted(sessionId)) return
    if (kind === 'feed' && sameAsRow({...recorded, attachments}, paneDrafts.cachedDraft(sessionId))) return
    const updatedAt = Date.now()
    persisted.setStore('draft', 'sent', (sent) => [...sent, updatedAt])
    const saving = paneDrafts.saveDraft({
      sessionId,
      text: recorded.text,
      selectionStart: recorded.selectionStart,
      selectionEnd: recorded.selectionEnd,
      attachments,
      items: recorded.items,
      updatedAt,
    })
    void keep(() =>
      writeDocument().catch((error: unknown) => {
        drafts.log.error({
          message: 'could not keep the draft stamp in the local draft',
          action: 'drafts',
          sessionId,
          error,
        })
      }),
    )
    void saving.then((saved) => {
      persisted.setStore('draft', (latest) => latest && settledDraft(latest, updatedAt, saved))
    })
  }
  const sendChanged = (
    recorded: LocalDraft,
    attachments: DraftRow['attachments'],
    row: DraftRow | null | undefined,
  ) => {
    if (sameAsRow({...recorded, attachments}, row)) return
    if (row === null && isEmptied(recorded)) return
    send(recorded, attachments, 'feed')
  }
  const encoded = (
    then: (recorded: LocalDraft, attachments: DraftRow['attachments'], row: DraftRow | null | undefined) => void,
  ) => {
    const draft = document.draft
    if (!draft || paneDrafts.sessionDeleted(sessionId) || paneDrafts.lockedOut()) return
    const recorded = structuredClone(unwrap(draft))
    const files = [...unwrap(document.files)]
    void encodeAttachments(files).then((encodedFiles) => {
      const row = paneDrafts.cachedDraft(sessionId)
      const {kept, dropped} = withinSocketBudget(sendableAttachments(recorded, files, encodedFiles, row))
      tellNotKept(dropped)
      then(recorded, kept, row)
    })
  }
  const feed = () => {
    if (sendable()) encoded(sendChanged)
  }
  const sendAgain = (recorded: LocalDraft, attachments: DraftRow['attachments']) => send(recorded, attachments, 'retry')
  const resend = () => encoded(sendAgain)
  const persisted = persistStore({
    store: document,
    setStore: setDocument,
    name: sessionId,
    storage: NoLocalHydration,
    delay: 0,
    serialize: (value) => JSON.stringify(value.draft),
    deserialize: () => ({draft: null, files: []}),
    write: () => {
      feed()
      return keep(writeDocument)
    },
    writeLeaving: () => {
      feed()
      return writeLeaving()
    },
  })
  const writer: ComposerDraftWriter = (_key, draft: ComposerDraft) => {
    const offsets = clampSelection(selection(), draft.draft)
    persisted.setStore(
      'files',
      draft.attachments.flatMap(({id, type, name, file}) => (file ? [{id, type, name, file}] : [])),
    )
    persisted.setStore('draft', {
      text: draft.draft,
      selectionStart: offsets.start,
      selectionEnd: offsets.end,
      attachments: draft.attachments.map(localAttachment),
      items: draft.items,
      syncedAt: untrack(() => document.draft?.syncedAt),
      sent: untrack(() => document.draft?.sent ?? []),
    })
  }
  const read = () => storedRead
  const kept = (): LocalDraft | null => {
    const state = persisted.state()
    if (state.status === 'hydrating' || state.status === 'disposed' || state.last === undefined) return null
    const parsed = LocalDraftSchema.safeParse(JSON.parse(state.last))
    return parsed.success ? parsed.data : null
  }
  const takeStored = (stored: LocalDraft) => {
    if (document.draft) return persisted.setStore('draft', 'syncedAt', stored.syncedAt)
    persisted.setStore('draft', structuredClone(stored))
  }
  const settle = (verdict: DraftReconcile, row: DraftRow | null, edited: boolean) => {
    if (!edited && verdict.kind === 'cleared') return persisted.setStore('draft', structuredClone(EMPTY_LOCAL_DRAFT))
    if (!edited && verdict.kind === 'engine' && row) return persisted.setStore('draft', rowLocalDraft(row))
    if (!document.draft) return
    if (verdict.kind === 'cleared') return persisted.setStore('draft', 'syncedAt', undefined)
    if (row) persisted.setStore('draft', (draft) => draft && settledDraft(draft, row.updatedAt, true))
  }
  const modelChoice = () => ({model: document.draft?.model, effort: document.draft?.effort})
  const setModelChoice: PaneDraftStorage['setModelChoice'] = (chosen) =>
    persisted.setStore('draft', (draft) => ({...(draft ?? EMPTY_LOCAL_DRAFT), ...chosen}))
  return {
    writer,
    typed: () => document.draft,
    feed,
    resend,
    read,
    kept,
    takeStored,
    settle,
    modelChoice,
    setModelChoice,
  }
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

function serializeDraft(text: string, attachments: DraftRow['attachments'], items: readonly DraftItem[]): string {
  return JSON.stringify({text, quote: null, attachments, items: durableItems(items)})
}

function serializeRow(row: DraftRow): string {
  return serializeDraft(row.text, row.attachments, row.items)
}

function restoredDraft(
  text: string,
  offsets: SelectionOffsets,
  encoded: DraftRow['attachments'],
  attachments: AttachmentState[],
  items: readonly DraftItem[],
): RestoredDraft {
  const serialized = serializeDraft(text, encoded, items)
  return {
    snapshot: {getItem: () => serialized, setItem: () => {}},
    selection: clampSelection(offsets, text),
    attachments,
  }
}

async function readKeptFiles(drafts: DraftStore | null, stored: LocalDraft | null): Promise<AttachmentState[]> {
  if (!drafts || !stored) return []
  return (await Promise.all(stored.attachments.map((attachment) => readLocalFiles(drafts, attachment)))).flat()
}

function localRestored(stored: LocalDraft, kept: AttachmentState[], row: DraftRow | null): RestoredDraft {
  const missing = differenceBy(stored.attachments, kept, (attachment) => attachment.id)
  const fromRow = intersectionBy(row?.attachments ?? [], missing, (attachment) => attachment.id)
  return restoredDraft(
    stored.text,
    {start: stored.selectionStart, end: stored.selectionEnd},
    fromRow,
    kept,
    stored.items,
  )
}

const CLEARED_DRAFT = restoredDraft('', {start: 0, end: 0}, [], [], [])

function rowRestored(
  verdict: DraftReconcile,
  stored: LocalDraft | null,
  kept: AttachmentState[],
  row: DraftRow | null,
): RestoredDraft | null {
  if (verdict.kind === 'engine' && row) {
    return restoredDraft(row.text, {start: row.selectionStart, end: row.selectionEnd}, row.attachments, [], row.items)
  }
  if (verdict.kind === 'cleared') return CLEARED_DRAFT
  if (verdict.kind === 'local' && stored) return localRestored(stored, kept, row)
  return null
}

function applyMode(verdict: DraftReconcile, edited: boolean, shown: LocalDraft | null): DraftApplyMode {
  if (edited) return 'merge'
  if (shown && (verdict.kind === 'engine' || verdict.kind === 'cleared')) return 'replace'
  return 'fill'
}

type DraftPlace = 'first' | 'last'

type RestorePhase = {kind: 'reading'} | {kind: 'unread'; shown: LocalDraft | null} | {kind: 'read'}

export type DraftContent = {text: string; attachments: readonly {id: string}[]; items: readonly DraftItem[]}

export function sameContent(draft: DraftContent, other: DraftContent): boolean {
  return (
    draft.text === other.text &&
    isEqual(draft.items, other.items) &&
    isEqual(
      draft.attachments.map((attachment) => attachment.id),
      other.attachments.map((attachment) => attachment.id),
    )
  )
}

function holdsDraft(kept: DraftContent | null | undefined, draft: DraftContent): boolean {
  if (!kept) return false
  return (
    kept.text === draft.text &&
    isEqual(kept.items, draft.items) &&
    differenceBy(draft.attachments, kept.attachments, (attachment) => attachment.id).length === 0
  )
}

function typedSince(typed: DraftContent | null, shown: DraftContent | null): boolean {
  if (!typed) return false
  return !shown || !sameContent(typed, shown)
}

function maySend(phase: RestorePhase, typed: DraftContent | null): boolean {
  if (phase.kind === 'unread') return typedSince(typed, phase.shown)
  return phase.kind === 'read'
}

const EMPTY_LOCAL_DRAFT: LocalDraft = {
  text: '',
  selectionStart: 0,
  selectionEnd: 0,
  attachments: [],
  items: [],
  sent: [],
}

function withoutOneSend(sent: number[], updatedAt: number): number[] {
  const at = sent.indexOf(updatedAt)
  if (at === -1) return sent
  return sent.toSpliced(at, 1)
}

function settledDraft(draft: LocalDraft, updatedAt: number, saved: boolean): LocalDraft {
  if (!saved) return {...draft, sent: withoutOneSend(draft.sent, updatedAt)}
  return {...draft, syncedAt: updatedAt, sent: draft.sent.slice(draft.sent.indexOf(updatedAt) + 1)}
}

function withSent(draft: LocalDraft, updatedAt: number): LocalDraft {
  return {...draft, sent: [...draft.sent, updatedAt]}
}

function isEmptied(typed: DraftContent): boolean {
  return typed.text === '' && typed.attachments.length === 0 && typed.items.length === 0
}

type KeptBase = {base: LocalDraft; encoded: DraftRow['attachments'] | undefined}

async function readLocalOnlyEncoded(
  drafts: DraftStore,
  stored: LocalDraft,
): Promise<DraftRow['attachments'] | undefined> {
  const files = (await readKeptFiles(drafts, stored)).flatMap(({id, type, name, file}) =>
    file ? [{id, type, name, file}] : [],
  )
  if (differenceBy(stored.attachments, files, (attachment) => attachment.id).length > 0) return undefined
  return sendableAttachments(stored, files, await encodeAttachments(files), undefined)
}

type ReadRow = (paneDrafts: PaneDrafts, sessionId: string) => Promise<DraftRow | null>

const readRowOrNone: ReadRow = (paneDrafts, sessionId) =>
  paneDrafts.readDraft(sessionId).catch((error: unknown) => {
    if (!isCancelledError(error))
      paneDrafts.log.error({message: 'could not read the saved draft', action: 'drafts', sessionId, error})
    return null
  })

const readRowOrFail: ReadRow = (paneDrafts, sessionId) => paneDrafts.readDraft(sessionId)

async function readKeptBase(paneDrafts: PaneDrafts, sessionId: string, readRow: ReadRow): Promise<KeptBase> {
  const drafts = paneDrafts.store
  const stored = drafts ? await readLocalDraft(drafts, sessionId) : null
  if (!drafts || !stored) {
    const row = await readRow(paneDrafts, sessionId)
    return row ? {base: rowLocalDraft(row), encoded: row.attachments} : {base: EMPTY_LOCAL_DRAFT, encoded: []}
  }
  const row = paneDrafts.cachedDraft(sessionId)
  if (row === undefined) return {base: stored, encoded: await readLocalOnlyEncoded(drafts, stored)}
  if (stored.syncedAt !== undefined && row === null) return {base: EMPTY_LOCAL_DRAFT, encoded: []}
  return {base: stored, encoded: row?.attachments ?? []}
}

function joinReturned(saved: string, text: string, place: DraftPlace): {text: string; caret: number} {
  if (saved === '') return {text, caret: text.length}
  if (place === 'first') return {text: `${text}\n${saved}`, caret: text.length}
  const joined = `${saved}\n${text}`
  return {text: joined, caret: joined.length}
}

function keepLocally(drafts: DraftStore, sessionId: string, draft: LocalDraft): Promise<boolean> {
  return drafts.setDocument(sessionId, draft).then(
    () => true,
    (error: unknown) => {
      drafts.log.error({
        message: 'could not keep the returned text in the local draft',
        action: 'drafts',
        sessionId,
        error,
      })
      return false
    },
  )
}

export type MovedDraft = {
  text: string
  attachments: LocalAttachment[]
  encoded: DraftRow['attachments']
  items: readonly DraftItem[]
}

const NOTHING_MOVED: MovedDraft = {text: '', attachments: [], encoded: [], items: []}

export function movesNothing(moved: MovedDraft | undefined): boolean {
  return !moved || isEmptied(moved)
}

function addToDraft(base: LocalDraft, added: MovedDraft, place: DraftPlace): LocalDraft {
  const attachments = [...base.attachments, ...added.attachments]
  const items = uniqBy([...base.items, ...added.items], (item) => item.key)
  if (added.text === '') return {...base, attachments, items}
  const {text, caret} = joinReturned(base.text, added.text, place)
  return {...base, text, selectionStart: caret, selectionEnd: caret, attachments, items}
}

type KeptSave = {updatedAt: number; keptLocally: boolean; saving: Promise<boolean>}

type DraftChange = {draft: LocalDraft; added: DraftRow['attachments']}

function keepChangedDraft(
  paneDrafts: PaneDrafts,
  keep: DraftWriteChain,
  sessionId: string,
  readRow: ReadRow,
  change: (base: LocalDraft) => Promise<DraftChange>,
): Promise<KeptSave> {
  return keep(async () => {
    const drafts = paneDrafts.store
    const {base, encoded} = await readKeptBase(paneDrafts, sessionId, readRow)
    const {draft, added} = await change(base)
    const updatedAt = Date.now()
    if (encoded === undefined) {
      const keptLocally = drafts ? await keepLocally(drafts, sessionId, draft) : false
      return {updatedAt, keptLocally, saving: UNSENT}
    }
    const keptLocally = drafts ? await keepLocally(drafts, sessionId, withSent(draft, updatedAt)) : false
    const {kept, dropped} = withinSocketBudget([...encoded, ...added])
    logNotKept(paneDrafts, sessionId, dropped)
    const saving = paneDrafts.saveDraft({
      sessionId,
      text: draft.text,
      selectionStart: draft.selectionStart,
      selectionEnd: draft.selectionEnd,
      attachments: kept,
      items: draft.items,
      updatedAt,
    })
    if (!keptLocally) await saving
    return {updatedAt, keptLocally, saving}
  })
}

function keepInDraft(
  paneDrafts: PaneDrafts,
  keep: DraftWriteChain,
  sessionId: string,
  place: DraftPlace,
  readAdded: () => Promise<MovedDraft>,
): Promise<KeptSave> {
  return keepChangedDraft(paneDrafts, keep, sessionId, readRowOrNone, async (base) => {
    const added = await readAdded()
    return {draft: addToDraft(base, added, place), added: added.encoded}
  })
}

export type SavedDraft = {
  readonly text: string
  readonly selection: SelectionOffsets
  readonly items: readonly DraftItem[]
}

export async function editDraft(
  paneDrafts: PaneDrafts,
  keep: DraftWriteChain,
  sessionId: string,
  edit: (draft: SavedDraft) => SavedDraft,
): Promise<void> {
  const kept = await keepChangedDraft(paneDrafts, keep, sessionId, readRowOrFail, async (base) => {
    const edited = edit({
      text: base.text,
      selection: clampSelection({start: base.selectionStart, end: base.selectionEnd}, base.text),
      items: base.items,
    })
    const draft = {
      ...base,
      text: edited.text,
      selectionStart: edited.selection.start,
      selectionEnd: edited.selection.end,
      items: [...edited.items],
    }
    return {draft, added: []}
  })
  settleKeptSave(paneDrafts, keep, sessionId, kept)
  if (kept.keptLocally || (await kept.saving)) return
  throw widgetErrors.DRAFT_NOT_KEPT({change: 'edited'})
}

async function settleKept(drafts: DraftStore, sessionId: string, updatedAt: number, saved: boolean): Promise<void> {
  const stored = await readLocalDraft(drafts, sessionId)
  if (!stored?.sent.includes(updatedAt)) return
  await keepLocally(drafts, sessionId, settledDraft(stored, updatedAt, saved))
}

export function settleKeptSave(paneDrafts: PaneDrafts, keep: DraftWriteChain, sessionId: string, kept: KeptSave): void {
  const drafts = paneDrafts.store
  if (!drafts) return
  void kept.saving.then((saved) => keep(() => settleKept(drafts, sessionId, kept.updatedAt, saved)))
}

export async function keepDraftImage(drafts: DraftStore, file: File): Promise<BlobReference | undefined> {
  if (file.size > MAX_INLINE_BYTES) {
    drafts.log.warn({
      message: 'the file is over the inline limit, so the local draft keeps no copy of it',
      limitBytes: MAX_INLINE_BYTES,
      action: 'drafts',
      name: file.name,
    })
    return undefined
  }
  return drafts.putBlob(file).catch((error: unknown) => {
    drafts.log.error({
      message: 'could not keep the attached image in the local draft store',
      action: 'drafts',
      name: file.name,
      error,
    })
    return undefined
  })
}

async function readAddedImage(drafts: DraftStore | null, file: File): Promise<MovedDraft> {
  const attachment = {id: crypto.randomUUID(), type: 'image', name: file.name}
  const blob = drafts ? await keepDraftImage(drafts, file) : undefined
  const local = {...attachment, contentType: file.type}
  return {
    text: '',
    attachments: [blob ? {...local, blob: {id: blob.id}} : local],
    encoded: await encodeAttachments([{...attachment, file}]),
    items: [],
  }
}

function keepImageInDraft(
  paneDrafts: PaneDrafts,
  keep: DraftWriteChain,
  sessionId: string,
  file: File,
): Promise<KeptSave> {
  return keepInDraft(paneDrafts, keep, sessionId, 'last', () => readAddedImage(paneDrafts.store, file))
}

function readRowMoved(row: DraftRow | null): MovedDraft {
  if (!row) return NOTHING_MOVED
  return {text: row.text, attachments: rowLocalDraft(row).attachments, encoded: row.attachments, items: row.items}
}

async function readStoredMoved(paneDrafts: PaneDrafts, sessionId: string, stored: LocalDraft): Promise<MovedDraft> {
  const files = (await readKeptFiles(paneDrafts.store, stored)).flatMap(({id, type, name, file}) =>
    file ? [{id, type, name, file}] : [],
  )
  const unfiled = differenceBy(stored.attachments, files, (attachment) => attachment.id)
  const row =
    unfiled.length === 0
      ? null
      : await paneDrafts.readDraft(sessionId).catch((error: unknown) => {
          if (!isCancelledError(error))
            paneDrafts.log.error({
              message: 'could not read the saved images of the deleted session draft',
              action: 'drafts',
              sessionId,
              error,
            })
          return null
        })
  const encoded = sendableAttachments(stored, files, await encodeAttachments(files), row)
  return {text: stored.text, attachments: stored.attachments, encoded, items: stored.items}
}

export async function readMovedDraft(
  paneDrafts: PaneDrafts,
  keep: DraftWriteChain,
  sessionId: string,
): Promise<MovedDraft> {
  const {store: drafts} = paneDrafts
  const stored = drafts ? await keep(() => readLocalDraft(drafts, sessionId)) : null
  if (stored) return readStoredMoved(paneDrafts, sessionId, stored)
  return readRowMoved(await paneDrafts.readDraft(sessionId))
}

export async function clearMovedDraft(paneDrafts: PaneDrafts, keep: DraftWriteChain, sessionId: string): Promise<void> {
  const {store: drafts} = paneDrafts
  if (drafts)
    await keep(() =>
      drafts.removeItem(sessionId).catch((error: unknown) => {
        paneDrafts.log.error({
          message: 'could not remove the local draft of the deleted session',
          action: 'drafts',
          sessionId,
          error,
        })
      }),
    )
  void paneDrafts.saveDraft({
    sessionId,
    text: '',
    selectionStart: 0,
    selectionEnd: 0,
    attachments: [],
    items: [],
    updatedAt: Date.now(),
  })
}

export async function carryMovedDraft(
  paneDrafts: PaneDrafts,
  keep: DraftWriteChain,
  sessionId: string,
  moved: MovedDraft,
): Promise<void> {
  const kept = await keepInDraft(paneDrafts, keep, sessionId, 'first', () => Promise.resolve(moved))
  settleKeptSave(paneDrafts, keep, sessionId, kept)
  if (kept.keptLocally || (await kept.saving)) return
  throw widgetErrors.DRAFT_NOT_KEPT({change: 'moved'})
}

const textAdded = (text: string, items: readonly DraftItem[]) => (): Promise<MovedDraft> =>
  Promise.resolve({...NOTHING_MOVED, text, items})

export function appendDraft(
  paneDrafts: PaneDrafts,
  keep: DraftWriteChain,
  sessionId: string,
  text: string,
  items: readonly DraftItem[] = [],
): Promise<KeptSave> {
  return keepInDraft(paneDrafts, keep, sessionId, 'last', textAdded(text, items))
}

export function prependDraft(
  paneDrafts: PaneDrafts,
  keep: DraftWriteChain,
  sessionId: string,
  text: string,
  items: readonly DraftItem[] = [],
): Promise<KeptSave> {
  return keepInDraft(paneDrafts, keep, sessionId, 'first', textAdded(text, items))
}

type DraftWrite = (
  paneDrafts: PaneDrafts,
  keep: DraftWriteChain,
  sessionId: string,
  text: string,
  items: readonly DraftItem[],
) => Promise<KeptSave>

export type DraftWriteChain = <T>(step: () => Promise<T>) => Promise<T>

export function makeDraftWriteChain(): DraftWriteChain {
  const log = useLog()
  let written: Promise<unknown> = Promise.resolve()
  return (step) => {
    const queued = written.then(step)
    written = queued.catch((error: unknown) =>
      log.error({message: 'a local draft step failed', action: 'drafts', error}),
    )
    return queued
  }
}

export function draftCacheSink(
  keep: DraftWriteChain,
  paneDrafts: PaneDrafts,
  sessionId: string,
  write: DraftWrite,
  onFailure: () => void,
): DraftSink {
  const logKeepFailure = (error: unknown) => {
    paneDrafts.log.error({message: 'could not keep the queued message as a draft', action: 'drafts', sessionId, error})
    onFailure()
  }
  const settleLater = async (kept: KeptSave): Promise<void> => {
    settleKeptSave(paneDrafts, keep, sessionId, kept)
    if (kept.keptLocally || (await kept.saving)) return
    onFailure()
  }
  return (returned) => {
    if (returned.text !== '' || returned.items.length > 0)
      void write(paneDrafts, keep, sessionId, returned.text, returned.items).then(settleLater).catch(logKeepFailure)
    for (const file of returned.files)
      void keepImageInDraft(paneDrafts, keep, sessionId, file).then(settleLater).catch(logKeepFailure)
  }
}

export function makeDraftStorage(
  paneDrafts: PaneDrafts,
  keep: DraftWriteChain,
  sessionId: string,
  notKept: (names: readonly string[]) => void,
): PaneDraftStorage {
  let cache: string | null = null
  let selection: SelectionOffsets | null = null
  let phase: RestorePhase = {kind: 'reading'}
  const draftRow = (draft: PersistedDraft) => {
    const offsets = clampSelection(selection, draft.text)
    return {
      sessionId,
      text: draft.text,
      selectionStart: offsets.start,
      selectionEnd: offsets.end,
      attachments: draft.attachments,
      items: draft.items,
    }
  }
  const persist = (draft: PersistedDraft) => {
    void paneDrafts.saveDraft({...draftRow(draft), updatedAt: Date.now()})
  }
  const persistTyped = () => {
    if (local) return local.feed()
    const typed = cached()
    if (typed) persist(typed)
  }
  const savedAlready = (draft: PersistedDraft): boolean => {
    const saved = paneDrafts.cachedDraft(sessionId)
    if (!saved) return false
    const {updatedAt: _updatedAt, ...savedRow} = saved
    return isEqual(savedRow, draftRow(draft))
  }
  const cached = () => (cache === null ? null : parseDraft(cache))
  const local = paneDrafts.store
    ? makeLocalDraftWriter(
        paneDrafts,
        paneDrafts.store,
        keep,
        sessionId,
        () => selection,
        () => mayPersist(),
        notKept,
      )
    : undefined
  const typedDraft = (): DraftContent | null => (local ? local.typed() : cached())
  const mayPersist = (): boolean => maySend(phase, typedDraft())
  const readStored = () => (local ? local.read() : Promise.resolve(null))
  const show = (stored: LocalDraft | null, kept: AttachmentState[], apply: DraftApply): LocalDraft | null => {
    if (!stored || !local) return null
    const typed = typedDraft()
    local.takeStored(stored)
    if (!(typed && isEmptied(typed))) apply(localRestored(stored, kept, null), typed ? 'merge' : 'fill')
    return stored
  }
  const keepUnread = (shown: LocalDraft | null) => {
    phase = {kind: 'unread', shown}
    const typed = typedDraft()
    if (typed && !isEmptied(typed) && mayPersist()) persistTyped()
  }
  const reconcileRow = (
    stored: LocalDraft | null,
    kept: AttachmentState[],
    shown: LocalDraft | null,
    row: DraftRow | null,
    apply: DraftApply,
  ) => {
    const verdict = reconcileDraft(stored, row, sameAsRow)
    const typed = typedDraft()
    const edited = typedSince(typed, shown)
    try {
      local?.settle(verdict, row, edited)
      const restored = rowRestored(verdict, stored, kept, row)
      if (restored && !(edited && typed && isEmptied(typed))) apply(restored, applyMode(verdict, edited, shown))
    } finally {
      phase = {kind: 'read'}
      if (local) local.feed()
      else if (typed && (row || !isEmptied(typed))) persistTyped()
    }
  }
  const readRow = (signal: AbortSignal): Promise<{row: DraftRow | null} | undefined> =>
    paneDrafts.readDraft(sessionId).then(
      (row) => ({row}),
      (error: unknown) => {
        if (!signal.aborted && !isCancelledError(error))
          paneDrafts.log.error({
            message: 'could not read the saved draft, the local draft stays',
            action: 'drafts',
            sessionId,
            error,
          })
        return undefined
      },
    )
  const retry = () => {
    if (local) return local.resend()
    const row = paneDrafts.cachedDraft(sessionId)
    if (row) void paneDrafts.saveDraft({...row, updatedAt: Date.now()})
  }
  return {
    writer: local?.writer,
    retry,
    keptHere: (draft) => holdsDraft(local?.kept(), draft),
    modelChoice: () => local?.modelChoice() ?? {},
    setModelChoice: (modelChoice) => local?.setModelChoice(modelChoice),
    storage: {
      getItem: () => {
        const row = paneDrafts.cachedDraft(sessionId)
        return row ? serializeRow(row) : cache
      },
      setItem: (_key, value) => {
        const stored = cached()
        cache = value
        const parsed = parseDraft(value)
        if (!parsed || !mayPersist()) return
        if (isCleared(parsed) && stored && isCleared(stored)) return
        if (savedAlready(parsed)) return
        persist(parsed)
      },
    },
    noteSelection: (offsets) => {
      selection = offsets
    },
    restore: async (apply, signal) => {
      const reading = readRow(signal)
      const stored = await readStored()
      const kept = await readKeptFiles(paneDrafts.store, stored)
      if (signal.aborted) return
      const shown = show(stored, kept, apply)
      const read = await reading
      if (signal.aborted) return
      if (!read) return keepUnread(shown)
      reconcileRow(stored, kept, shown, read.row, apply)
    },
  }
}
