import {z} from 'zod'
import {isUndefined, omit, omitBy} from 'es-toolkit'
import type {DraftItem} from '@conciv/types/chat-types'
import {type NoteComment, NoteCommentSchema} from '@conciv/types/chat-message-types'

export const NoteContextItem = NoteCommentSchema.extend({commentId: z.string()})

export type NoteContextItem = z.infer<typeof NoteContextItem>

export function durableNote<Note extends NoteComment>(note: Note) {
  return omit(note, ['live'])
}

function contextItemKey(item: NoteContextItem) {
  return `note:${item.origin}:c=${item.commentId}`
}

export function noteValue(note: NoteComment): DraftItem['value'] {
  return omitBy({...note, live: note.live && omitBy(note.live, isUndefined)}, isUndefined)
}

export function decodeNotes(items: readonly DraftItem[]) {
  return items.flatMap((item) => {
    const note = NoteContextItem.safeParse(item.value)

    return note.success ? [{key: item.key, note: note.data}] : []
  })
}

const ClaimsNoteSchema = z.object({type: NoteCommentSchema.shape.type})

export function claimsNote(value: DraftItem['value']) {
  return ClaimsNoteSchema.safeParse(value).success
}

export function noteItem(note: NoteContextItem) {
  return {key: contextItemKey(note), value: noteValue(note)}
}
