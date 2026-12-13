import type {QueuedMessage} from '@conciv/client/chat'
import type {ContentPart, NoteComment} from '@conciv/types/chat-message-types'
import {
  composeAttachmentAdapters,
  createSimpleImageAttachmentAdapter,
  createTextAttachmentAdapter,
  partIsModelOnly,
  type AttachmentAdapter,
  type AttachmentState,
} from '@conciv/ui-kit-chat'
import {commentContextItem, formatNoteComment, readPromptPresentation} from '../composer/comment-note.js'
import {noteItem} from '../composer/note-schema.js'
import type {ReturnedDraft} from '../app/draft-edits.js'

const IMAGE_ATTACHMENT_ADAPTER = createSimpleImageAttachmentAdapter()
const TEXT_ATTACHMENT_ADAPTER = createTextAttachmentAdapter()

export function paneAttachments(imageInput: unknown): AttachmentAdapter {
  const image = imageInput === 'native' || imageInput === 'fileRef' ? IMAGE_ATTACHMENT_ADAPTER : undefined
  return composeAttachmentAdapters([...(image ? [image] : []), TEXT_ATTACHMENT_ADAPTER])
}

type DraftSink = (returned: ReturnedDraft) => void

export type QueueOwner = {queue: () => readonly QueuedMessage[]; cancelQueued: (id: string) => void}

function queuedNotes(content: QueuedMessage['content']): NoteComment[] {
  return typeof content === 'string' ? [] : (readPromptPresentation(content.metadata)?.comments ?? [])
}

function visibleParts(content: QueuedMessage['content']): ContentPart[] {
  const body = typeof content === 'string' ? content : content.content
  if (typeof body === 'string') return [{type: 'text', content: body}]
  return body.filter((part) => !partIsModelOnly(part))
}

function typedParts(content: QueuedMessage['content']): ContentPart[] {
  const notes = queuedNotes(content)
  if (typeof content === 'string' || notes.length === 0) return visibleParts(content)
  const displayText = readPromptPresentation(content.metadata)?.displayText ?? ''
  if (typeof content.content === 'string') return displayText === '' ? [] : [{type: 'text', content: displayText}]
  return withoutAppendedSentences(visibleParts(content), notes.map(formatNoteComment).join('\n'))
}

function withoutAppendedSentences(parts: ContentPart[], sentences: string): ContentPart[] {
  const appended = parts.at(-1)
  if (appended?.type !== 'text' || appended.content.trimStart() !== sentences) return parts
  return parts.slice(0, -1)
}

function partAttachment(part: ContentPart): AttachmentState[] {
  if (part.type === 'text' || part.source.type !== 'data') return []
  const bytes = Uint8Array.from(atob(part.source.value), (character) => character.charCodeAt(0))
  const file = new File([bytes], part.type, {type: part.source.mimeType})
  return [
    {
      id: crypto.randomUUID(),
      type: 'image',
      name: file.name,
      contentType: file.type,
      file,
      status: {type: 'requires-action', reason: 'composer-send'},
    },
  ]
}

export function returnQueueToDraft(owner: QueueOwner, sink: DraftSink): void {
  const queued = owner.queue()
  for (const item of queued) owner.cancelQueued(item.id)
  putBackInDraft(queued, sink)
}

export function putBackInDraft(items: readonly QueuedMessage[], sink: DraftSink): void {
  const parts = items.flatMap((item) => typedParts(item.content))
  sink({
    text: parts.flatMap((part) => (part.type === 'text' ? [part.content] : [])).join('\n'),
    attachments: parts.flatMap(partAttachment),
    items: items.flatMap((item) => queuedNotes(item.content)).map((note) => noteItem(commentContextItem(note))),
  })
}
