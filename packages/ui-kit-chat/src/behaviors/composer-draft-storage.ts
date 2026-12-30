import {z} from 'zod'
import {sumBy, uniqBy} from 'es-toolkit'
import {DraftItemSchema} from '@conciv/types/chat-types'
import type {ComposerDraft} from '../primitives/composer/composer-context.js'
import {
  type BaseAttachment,
  fileToDataSource,
  type PendingAttachment,
} from '../primitives/attachment/attachment-adapter.js'

export type DraftStorage = Pick<Storage, 'getItem' | 'setItem'>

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

const PersistedDraftSchema = PersistedMessageSchema.extend({
  inFlight: PersistedMessageSchema.nullable().catch(null),
})

export type PersistedComposerDraft = z.infer<typeof PersistedDraftSchema>

type PersistedMessage = z.infer<typeof PersistedMessageSchema>

export type ComposerDraftRecord = {draft: ComposerDraft; inFlight: ComposerDraft | null}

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

function toComposerDraft(message: PersistedMessage): ComposerDraft {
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

export function readComposerDraft(storage: DraftStorage, key: string): ComposerDraft | null {
  const raw = storage.getItem(key)
  if (!raw) return null
  const parsed = PersistedDraftSchema.safeParse(parseJson(raw))
  if (!parsed.success) return null
  const draft = toComposerDraft(parsed.data)
  if (!parsed.data.inFlight) return draft
  return mergeUnsentMessage(draft, toComposerDraft(parsed.data.inFlight))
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

export async function encodeAttachments(
  attachments: readonly EncodableAttachment[],
  allowance: number = MAX_PERSISTED_ATTACHMENT_CHARACTERS,
): Promise<PersistedComposerDraft['attachments']> {
  const encoded: PersistedAttachment[] = []
  let budget = allowance
  for (const attachment of attachments) {
    const persisted = await encodeAttachment(attachment, budget)
    for (const entry of persisted) budget -= entry.data.length
    encoded.push(...persisted)
  }
  return encoded
}

async function encodeMessage(draft: ComposerDraft, allowance: number): Promise<PersistedMessage> {
  return {
    text: draft.draft,
    quote: draft.quote,
    attachments: await encodeAttachments(draft.attachments, allowance),
    items: draft.items,
  }
}

export async function writeComposerDraft(
  storage: DraftStorage,
  key: string,
  record: ComposerDraftRecord,
  isLatest: () => boolean = () => true,
): Promise<void> {
  const draft = await encodeMessage(record.draft, MAX_PERSISTED_ATTACHMENT_CHARACTERS)
  const spent = sumBy(draft.attachments, (entry) => entry.data.length)
  const payload: PersistedComposerDraft = {
    ...draft,
    inFlight: record.inFlight
      ? await encodeMessage(record.inFlight, MAX_PERSISTED_ATTACHMENT_CHARACTERS - spent)
      : null,
  }
  if (!isLatest()) return
  try {
    storage.setItem(key, JSON.stringify(payload))
  } catch {
    return
  }
}
