import {chatKitErrors} from '@conciv/errors'
import type {DraftItem} from '@conciv/types/chat-types'
import {type Accessor, createContext, useContext} from 'solid-js'
import type {Attachment, AttachmentAdapter} from '../attachment/attachment-adapter.js'

export type ComposerDraft = {draft: string; attachments: Attachment[]; quote: string | null; items: DraftItem[]}

export type ComposerContextValue = {
  attachments: Accessor<Attachment[]>
  attachmentAdapter: Accessor<AttachmentAdapter | undefined>
  addAttachment: (file: File) => Promise<string | null>
  addFiles: (files: readonly File[]) => Promise<void>
  hasAttachment: (id: string) => boolean
  replaceAttachment: (id: string, file: File) => Promise<string | null>
  removeAttachment: (id: string) => Promise<void>
  sendingAttachments: Accessor<boolean>
  snapshotDraft: () => ComposerDraft
  restoreDraft: (draft: ComposerDraft) => void
  clearDraft: () => void
  quote: Accessor<string | null>
  setQuote: (value: string | null) => void
  items: Accessor<DraftItem[]>
  staged: Accessor<number>
  addItem: (item: DraftItem) => void
  removeItem: (key: string) => void
  updateItem: (key: string, value: DraftItem['value']) => void
  editing: Accessor<boolean>
  setEditing: (value: boolean) => void
  dictating: Accessor<boolean>
  setDictating: (value: boolean) => void
  element: Accessor<HTMLFormElement | undefined>
  submit: () => Promise<void>
}

const ComposerContext = createContext<ComposerContextValue>()

export const ComposerProvider = ComposerContext.Provider

export function useComposerContext(): ComposerContextValue {
  const context = useContext(ComposerContext)
  if (!context) throw chatKitErrors.OUTSIDE_PROVIDER({part: 'Composer.*', provider: 'a Composer.Root'})
  return context
}
