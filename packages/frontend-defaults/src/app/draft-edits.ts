import {uniqBy} from 'es-toolkit'
import type {AttachmentState} from '@conciv/ui-kit-chat'
import type {DraftItem} from '@conciv/types/chat-types'
import type {Draft} from './session-draft.js'

export type ReturnedDraft = {
  text: string
  attachments: readonly AttachmentState[]
  items: readonly DraftItem[]
}

type DraftPlace = 'first' | 'last'

function joinText(saved: string, text: string, place: DraftPlace): {text: string; caret: number} {
  if (saved === '') return {text, caret: text.length}
  if (place === 'first') return {text: `${text}\n${saved}`, caret: text.length}
  const joined = `${saved}\n${text}`
  return {text: joined, caret: joined.length}
}

export function withReturned(draft: Draft, returned: ReturnedDraft, place: DraftPlace): Draft {
  const attachments = [...draft.attachments, ...returned.attachments]
  const items = uniqBy([...draft.items, ...returned.items], (item) => item.key)
  if (returned.text === '') return {...draft, attachments, items}
  const {text, caret} = joinText(draft.draft, returned.text, place)
  return {...draft, draft: text, attachments, items, selection: {start: caret, end: caret}}
}

export function withMoved(target: Draft, moved: Draft): Draft {
  return withReturned(target, {text: moved.draft, attachments: moved.attachments, items: moved.items}, 'first')
}

export function isEmptyDraft(draft: Draft): boolean {
  return draft.draft === '' && draft.attachments.length === 0 && draft.items.length === 0
}
