import {z} from 'zod'
import {uniqBy} from 'es-toolkit'
import {DraftItemSchema} from '@conciv/types/chat-types'
import type {ComposerDraft} from '../primitives/composer/composer-context.js'
import {
  type BaseAttachment,
  fileToDataSource,
  type PendingAttachment,
} from '../primitives/attachment/attachment-adapter.js'

export type DraftStorage = {
  getItem: (key: string) => PersistedComposerDraft | null
  setItem: (key: string, draft: PersistedComposerDraft) => void
}

const MAX_PERSISTED_ATTACHMENT_CHARACTERS = 1_000_000

const PersistedAttachmentSchema = z.object({
  id: z.string(),
  type: z.string(),
  name: z.string(),
  contentType: z.string(),
  data: z.string(),
})

const PersistedMessageSchema = z.object({
  text: z.string().catch(''),
  quote: z.string().nullable().catch(null),
  attachments: z.array(PersistedAttachmentSchema).catch([]),
  items: z
    .array(z.unknown())
    .catch([])
    .transform((entries) => entries.flatMap((entry) => DraftItemSchema.safeParse(entry).data ?? [])),
})

export type PersistedComposerDraft = z.infer<typeof PersistedMessageSchema>

type PersistedAttachment = z.infer<typeof PersistedAttachmentSchema>

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}

function decodeBytes(data: string): Uint8Array<ArrayBuffer> | null {
  try {
    const binary = atob(data)
    const bytes = new Uint8Array(new ArrayBuffer(binary.length))
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
    return bytes
  } catch {
    return null
  }
}

function toPendingAttachment(persisted: PersistedAttachment): PendingAttachment[] {
  const bytes = decodeBytes(persisted.data)
  if (!bytes) return []
  return [
    {
      id: persisted.id,
      type: persisted.type,
      name: persisted.name,
      contentType: persisted.contentType,
      file: new File([bytes], persisted.name, {type: persisted.contentType}),
      status: {type: 'requires-action', reason: 'composer-send'},
    },
  ]
}

function toComposerDraft(message: PersistedComposerDraft): ComposerDraft {
  return {
    draft: message.text,
    quote: message.quote,
    attachments: message.attachments.flatMap(toPendingAttachment),
    items: uniqBy(message.items, (item) => item.key),
  }
}

export function mergeStaged(current: ComposerDraft, source: ComposerDraft): ComposerDraft {
  const currentIds = new Set(current.attachments.map((value) => value.id))
  return {
    ...current,
    attachments: [...current.attachments, ...source.attachments.filter((value) => !currentIds.has(value.id))],
    items: uniqBy([...current.items, ...source.items], (item) => item.key),
  }
}

export function mergeUnsentMessage(current: ComposerDraft, unsent: ComposerDraft): ComposerDraft {
  return {
    ...mergeStaged(current, unsent),
    draft: [unsent.draft, current.draft].filter((value) => value !== '').join('\n'),
    quote: current.quote ?? unsent.quote,
  }
}

export function jsonDraftStorage(storage: Pick<Storage, 'getItem' | 'setItem'>): DraftStorage {
  return {
    getItem: (key) => {
      const raw = storage.getItem(key)
      if (!raw) return null
      const parsed = PersistedMessageSchema.safeParse(parseJson(raw))
      if (parsed.success) return parsed.data
      reportError(parsed.error)
      return null
    },
    setItem: (key, draft) => storage.setItem(key, JSON.stringify(draft)),
  }
}

export function readComposerDraft(storage: DraftStorage, key: string): ComposerDraft | null {
  const message = storage.getItem(key)
  return message ? toComposerDraft(message) : null
}

export function decodeHandoff(raw: string): ComposerDraft {
  return toComposerDraft(PersistedMessageSchema.parse(JSON.parse(raw)))
}

function persistedMessage(draft: ComposerDraft, attachments: PersistedAttachment[] = []): PersistedComposerDraft {
  return {text: draft.draft, quote: draft.quote, items: [...draft.items], attachments}
}

export function serializeMessage(draft: ComposerDraft, attachments: PersistedAttachment[] = []): string {
  return JSON.stringify(persistedMessage(draft, attachments))
}

export type EncodableAttachment = Pick<BaseAttachment, 'id' | 'type' | 'name'> & {file?: File}

async function encodeAttachment(attachment: EncodableAttachment, budget: number): Promise<PersistedAttachment[]> {
  if (!attachment.file) return []
  const source = await fileToDataSource(attachment.file).catch((error: unknown) => {
    reportError(error)
    return null
  })
  if (!source || source.value.length > budget) return []
  return [
    {
      id: attachment.id,
      type: attachment.type,
      name: attachment.name,
      contentType: source.mimeType,
      data: source.value,
    },
  ]
}

type KeptAttachments = {kept: PersistedAttachment[]; dropped: readonly string[]}

async function encodeWithin(attachments: readonly EncodableAttachment[], allowance: number): Promise<KeptAttachments> {
  const kept: PersistedAttachment[] = []
  const dropped: string[] = []
  let budget = allowance
  for (const attachment of attachments) {
    const persisted = await encodeAttachment(attachment, budget)
    if (persisted.length === 0 && attachment.file) dropped.push(attachment.name)
    for (const entry of persisted) budget -= entry.data.length
    kept.push(...persisted)
  }
  return {kept, dropped}
}

export async function encodeAttachments(
  attachments: readonly EncodableAttachment[],
): Promise<PersistedComposerDraft['attachments']> {
  return (await encodeWithin(attachments, Number.POSITIVE_INFINITY)).kept
}

export function savedAttachments(attachments: readonly EncodableAttachment[]): Promise<KeptAttachments> {
  return encodeWithin(attachments, MAX_PERSISTED_ATTACHMENT_CHARACTERS)
}

export async function writeComposerDraft(
  storage: DraftStorage,
  key: string,
  draft: ComposerDraft,
  isLatest: () => boolean = () => true,
): Promise<readonly string[] | null> {
  const {kept, dropped} = await savedAttachments(draft.attachments)
  if (!isLatest()) return null
  try {
    storage.setItem(key, persistedMessage(draft, kept))
  } catch (error) {
    reportError(error)
    return null
  }
  return dropped
}
