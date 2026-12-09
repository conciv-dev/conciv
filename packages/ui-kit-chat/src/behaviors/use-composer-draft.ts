import {createEffect, onCleanup} from 'solid-js'
import {AsyncDebouncer} from '@tanstack/pacer'
import {makeEventListener} from '@solid-primitives/event-listener'
import type {ComposerDraft} from '../primitives/composer/composer-context.js'
import {writeComposerDraft, type ComposerDraftStore} from './composer-draft-storage.js'

const DRAFT_WRITE_DELAY_MS = 300

export type ComposerDraftWriter = (key: string, draft: ComposerDraft) => void

export type ComposerDraftPersistenceOptions = {
  storage: () => ComposerDraftStore | undefined
  writer?: () => ComposerDraftWriter | undefined
  key: () => string
  draft: () => ComposerDraft
}

type DraftWrite = (store: ComposerDraftStore, key: string, draft: ComposerDraft) => Promise<void>

type DraftDebouncer = AsyncDebouncer<DraftWrite>

function isCleared(draft: ComposerDraft): boolean {
  return draft.draft === '' && draft.attachments.length === 0 && draft.quote === null && draft.items.length === 0
}

function wasTyped(previous: ComposerDraft | undefined): boolean {
  return previous !== undefined && !isCleared(previous)
}

function writeToDocument(
  write: ComposerDraftWriter,
  key: string,
  draft: ComposerDraft,
  previous: ComposerDraft | undefined,
): ComposerDraft {
  if (!isCleared(draft) || wasTyped(previous)) write(key, draft)
  return draft
}

function writeToStorage(
  debouncer: DraftDebouncer,
  write: DraftWrite,
  store: ComposerDraftStore,
  key: string,
  draft: ComposerDraft,
  previous: ComposerDraft | undefined,
): ComposerDraft {
  if (!isCleared(draft)) {
    void debouncer.maybeExecute(store, key, draft)
    return draft
  }
  debouncer.cancel()
  if (wasTyped(previous)) void write(store, key, draft)
  return draft
}

export function useComposerDraftPersistence(options: ComposerDraftPersistenceOptions): () => void {
  let latestWrite = 0
  const write: DraftWrite = (store, key, draft) => {
    const turn = ++latestWrite
    return writeComposerDraft(store, key, draft, () => turn === latestWrite)
  }
  const debouncer = new AsyncDebouncer(write, {wait: DRAFT_WRITE_DELAY_MS})
  createEffect<ComposerDraft | undefined>((previous) => {
    const draft = options.draft()
    const documentWriter = options.writer?.()
    if (documentWriter) return writeToDocument(documentWriter, options.key(), draft, previous)
    const store = options.storage()
    if (!store) return previous
    return writeToStorage(debouncer, write, store, options.key(), draft, previous)
  })
  const flush = () => void debouncer.flush()
  makeEventListener(window, 'pagehide', flush)
  onCleanup(flush)
  return flush
}
