import {createMemo, createSignal, untrack, type Accessor} from 'solid-js'
import {reconcile, type SetStoreFunction, type Store} from 'solid-js/store'
import {cloneDeep, isEqual} from 'es-toolkit'

export type Kept<T> = {
  value: Accessor<T>
  stored: Accessor<T>
  set: (value: T) => void
  save: () => void
  discard: () => void
}

type PersistedPair<T> = readonly [Store<T>, SetStoreFunction<T>, ...unknown[]]

type KeptStore<T> = Kept<T> & {reset: (initial: T) => void}

export function keep<T extends object>(pair: PersistedPair<T>): KeptStore<T> {
  const [store, setStore] = pair
  const stored = createMemo(() => cloneDeep(store), undefined, {equals: isEqual})
  const [draft, setDraft] = createSignal<{value: T} | null>(null)
  const value = createMemo(() => draft()?.value ?? stored())
  const write = (next: T): void => {
    setStore(reconcile(next))
    setDraft(null)
  }
  return {
    value,
    stored,
    set: (next) => setDraft({value: next}),
    save: () => write(untrack(value)),
    discard: () => setDraft(null),
    reset: write,
  }
}

export function field<W, T>(options: {kept: Kept<W>; get: (whole: W) => T; put: (value: T) => W}): Kept<T> {
  const {kept, get, put} = options
  return {
    value: () => get(kept.value()),
    stored: () => get(kept.stored()),
    set: (next) => kept.set(put(next)),
    save: kept.save,
    discard: kept.discard,
  }
}
