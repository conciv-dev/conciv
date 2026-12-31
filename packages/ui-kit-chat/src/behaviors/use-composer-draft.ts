import {AsyncDebouncer} from '@tanstack/pacer'
import {createEffect, onCleanup} from 'solid-js'
import {makeEventListener} from '@solid-primitives/event-listener'
import type {ComposerDraft} from '../primitives/composer/composer-context.js'
import {type DraftStorage, writeComposerDraft} from './composer-draft-storage.js'

const DRAFT_WRITE_DELAY_MS = 300

export type ComposerDraftWriter = (key: string, draft: ComposerDraft) => void

export type ComposerDraftPersistenceOptions = {
  storage: () => DraftStorage | undefined
  writer?: () => ComposerDraftWriter | undefined
  key: () => string
  draft: () => ComposerDraft
  onDropped?: (names: readonly string[]) => void
}

type DraftWrite = (storage: DraftStorage, key: string, draft: ComposerDraft) => Promise<void>

function isEmptyMessage(draft: ComposerDraft): boolean {
  return draft.draft === '' && draft.attachments.length === 0 && draft.quote === null && draft.items.length === 0
}

export function useComposerDraftPersistence(options: ComposerDraftPersistenceOptions): () => void {
  let latestWrite = 0
  let told = ''
  const tell = (dropped: readonly string[]) => {
    const names = dropped.join(', ')
    if (names === told) return
    told = names
    if (dropped.length > 0) options.onDropped?.(dropped)
  }
  const write: DraftWrite = async (storage, key, draft) => {
    const turn = ++latestWrite
    const dropped = await writeComposerDraft(storage, key, draft, () => turn === latestWrite)
    if (dropped) tell(dropped)
  }
  const debouncer = new AsyncDebouncer(write, {wait: DRAFT_WRITE_DELAY_MS})
  createEffect<ComposerDraft | undefined>((previous) => {
    const draft = options.draft()
    const documentWriter = options.writer?.()
    const empty = isEmptyMessage(draft)
    const changed = !empty || (previous !== undefined && !isEmptyMessage(previous))
    if (documentWriter) {
      if (changed) documentWriter(options.key(), draft)
      return draft
    }
    const storage = options.storage()
    if (!storage) return previous
    if (!empty) void debouncer.maybeExecute(storage, options.key(), draft)
    else {
      debouncer.cancel()
      if (changed) void write(storage, options.key(), draft)
    }
    return draft
  })
  const flush = () => void debouncer.flush()
  makeEventListener(window, 'pagehide', flush)
  onCleanup(flush)
  return flush
}
