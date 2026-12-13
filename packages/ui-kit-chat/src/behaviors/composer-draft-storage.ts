import {fileToDataSource, type BaseAttachment} from '../primitives/attachment/attachment-adapter.js'

const MAX_PERSISTED_ATTACHMENT_CHARACTERS = 1_000_000

type PersistedAttachment = {id: string; type: string; name: string; contentType: string; data: string}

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

export async function encodeAttachments(attachments: readonly EncodableAttachment[]): Promise<PersistedAttachment[]> {
  const encoded: PersistedAttachment[] = []
  let budget = MAX_PERSISTED_ATTACHMENT_CHARACTERS
  for (const attachment of attachments) {
    const persisted = await encodeAttachment(attachment, budget)
    for (const entry of persisted) budget -= entry.data.length
    encoded.push(...persisted)
  }
  return encoded
}
