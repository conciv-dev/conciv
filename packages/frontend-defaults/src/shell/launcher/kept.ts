import {cloneDeep, isEqual} from 'es-toolkit'
import {createWritableMemo} from '@solid-primitives/memo'
import {type Accessor, createMemo, untrack} from 'solid-js'
import {reconcile, type SetStoreFunction, type Store} from 'solid-js/store'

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
  const [value, setValue] = createWritableMemo(stored)
  const show = (next: T): void => void setValue(() => next)
  const write = (next: T): void => {
    setStore(reconcile(next))
    show(untrack(stored))
  }
  return {
    value,
    stored,
    set: show,
    save: () => write(untrack(value)),
    discard: () => show(untrack(stored)),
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
