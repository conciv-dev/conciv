import {AsyncDebouncer} from '@tanstack/pacer'
import {createEffect, onCleanup} from 'solid-js'
import {makeEventListener} from '@solid-primitives/event-listener'
import type {ComposerDraft} from '../primitives/composer/composer-context.js'
import {type ComposerDraftRecord, type DraftStorage, writeComposerDraft} from './composer-draft-storage.js'

const DRAFT_WRITE_DELAY_MS = 300

export type ComposerDraftWriter = (key: string, draft: ComposerDraft) => void

export type ComposerDraftPersistenceOptions = {
  storage: () => DraftStorage | undefined
  writer?: () => ComposerDraftWriter | undefined
  key: () => string
  record: () => ComposerDraftRecord
  onDropped?: (names: readonly string[]) => void
}

type DraftWrite = (storage: DraftStorage, key: string, record: ComposerDraftRecord) => Promise<void>

type DraftDebouncer = AsyncDebouncer<DraftWrite>

function isEmptyMessage(draft: ComposerDraft): boolean {
  return draft.draft === '' && draft.attachments.length === 0 && draft.quote === null && draft.items.length === 0
}

function isCleared(record: ComposerDraftRecord): boolean {
  return record.inFlight === null && isEmptyMessage(record.draft)
}

function wasTyped(previous: ComposerDraftRecord | undefined): boolean {
  return previous !== undefined && !isCleared(previous)
}

function writeToDocument(
  write: ComposerDraftWriter,
  key: string,
  record: ComposerDraftRecord,
  previous: ComposerDraftRecord | undefined,
): ComposerDraftRecord {
  if (!isCleared(record) || wasTyped(previous)) write(key, record.draft)
  return record
}

function writeToStorage(
  debouncer: DraftDebouncer,
  write: DraftWrite,
  storage: DraftStorage,
  key: string,
  record: ComposerDraftRecord,
  previous: ComposerDraftRecord | undefined,
): ComposerDraftRecord {
  if (!isCleared(record)) {
    void debouncer.maybeExecute(storage, key, record)
    return record
  }
  debouncer.cancel()
  if (wasTyped(previous)) void write(storage, key, record)
  return record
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
  const write: DraftWrite = async (storage, key, record) => {
    const turn = ++latestWrite
    const dropped = await writeComposerDraft(storage, key, record, () => turn === latestWrite)
    if (dropped) tell(dropped)
  }
  const debouncer = new AsyncDebouncer(write, {wait: DRAFT_WRITE_DELAY_MS})
  createEffect<ComposerDraftRecord | undefined>((previous) => {
    const record = options.record()
    const documentWriter = options.writer?.()
    if (documentWriter) return writeToDocument(documentWriter, options.key(), record, previous)
    const storage = options.storage()
    if (!storage) return previous
    return writeToStorage(debouncer, write, storage, options.key(), record, previous)
  })
  const flush = () => void debouncer.flush()
  makeEventListener(window, 'pagehide', flush)
  onCleanup(flush)
  return flush
}
