import {Debouncer} from '@tanstack/pacer'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {makeEventListener} from '@solid-primitives/event-listener'
import {reconcile, type SetStoreFunction, type Store} from 'solid-js/store'
import {batch, createMemo, createSignal, getOwner, onCleanup, untrack} from 'solid-js'
import type {AsyncStorage, PersistenceSyncAPI, SyncStorage} from '@solid-primitives/storage'
import {
  createPersistStoreState,
  isPersistReady,
  needsPersistFlush,
  type PersistStoreEffect,
  type PersistStoreEvent,
  transitionPersistStore,
} from './persist-machine'

const persistSaveDelay = 100

const EDITED: PersistStoreEvent = Object.freeze({type: 'edited', baseline: undefined})

const LEFT: PersistStoreEvent = Object.freeze({type: 'left'})

export function persistStore<T extends object>(input: {
  store: Store<T>
  setStore: SetStoreFunction<T>
  name: string
  storage: SyncStorage | AsyncStorage
  serialize: (value: T) => string
  deserialize: (raw: string) => T
  sync?: PersistenceSyncAPI
  delay?: number
  write?: (value: T, serialized: string) => Promise<void>
  writeLeaving?: (value: T, serialized: string) => Promise<void>
}) {
  const log = useLog()
  const delay = input.delay ?? persistSaveDelay
  const init = input.storage.getItem(input.name)
  const initial = createPersistStoreState(init instanceof Promise ? {async: true} : {raw: init})
  const [persistState, setPersistState] = createSignal(initial.state)
  const dispatch = (event: PersistStoreEvent, write = input.write) => {
    const prev = untrack(persistState)
    const next = transitionPersistStore(prev, event)

    if (next.state === prev && next.effects.length === 0) return

    batch(() => {
      setPersistState(next.state)
      next.effects.forEach((effect) => run(effect, write))
    })
  }

  const run = (effect: PersistStoreEffect, write = input.write) => {
    if (effect.type === 'hydrate') return input.setStore(reconcile(input.deserialize(effect.raw)))

    if (effect.type === 'schedule-save') return saver.maybeExecute()

    input.sync?.[1](input.name, effect.serialized)
    const failed = () => dispatch({type: 'write.failed', save: effect})
    const settled = () => dispatch({type: 'write.settled', save: effect})

    const result: unknown = write
      ? write(input.store, effect.serialized)
      : input.storage.setItem(input.name, effect.serialized)

    if (result === false) return failed()

    if (!(result instanceof Promise)) return settled()

    result.then(settled, (error: unknown) => {
      log.error({message: 'write failed', action: 'persistence', name: input.name, error})
      failed()
    })
  }

  const flushWith = (write: typeof input.write) => () => {
    saver.cancel()

    if (!needsPersistFlush(untrack(persistState))) return
    dispatch({type: 'flushed', serialized: untrack(() => input.serialize(input.store))}, write)
  }
  const flush = flushWith(input.write)
  const saver = new Debouncer(flush, {wait: delay})
  const writeLeaving = input.writeLeaving ?? input.write
  const flushLeaving = () => {
    dispatch(LEFT, writeLeaving)
    flushWith(writeLeaving)()
  }
  makeEventListener(document, 'visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush()
  })
  makeEventListener(window, 'pagehide', flushLeaving)

  const apply = input.setStore as unknown as (...values: unknown[]) => void

  const setStore = ((...values: unknown[]) => {
    const current = untrack(persistState)

    const baseline =
      current.status === 'hydrating' && !current.edit ? untrack(() => input.serialize(input.store)) : undefined

    apply(...values)

    dispatch(baseline === undefined ? EDITED : {type: 'edited', baseline})
  }) as unknown as SetStoreFunction<T>

  initial.effects.forEach((effect) => run(effect))

  if (init instanceof Promise) {
    void init.then(
      (raw) => dispatch({type: 'init.resolved', raw}),
      () => dispatch({type: 'init.failed'}),
    )
  }

  input.sync?.[0]((data) => {
    if (data.key !== input.name || (data.url ?? location.href) !== location.href) return

    if (!data.newValue) return
    dispatch({type: 'remote.received', raw: data.newValue})
  })

  if (getOwner()) {
    onCleanup(() => {
      const serialized = needsPersistFlush(untrack(persistState))
        ? untrack(() => input.serialize(input.store))
        : undefined

      saver.cancel()
      dispatch({type: 'disposed', serialized}, writeLeaving)
    })
  }

  const ready = createMemo(() => isPersistReady(persistState()))

  const written = () => {
    const current = persistState()
    return current.status === 'hydrating' || current.status === 'disposed' ? undefined : current.last
  }

  let decoded: {serialized: string; value: T} | undefined

  const last = () => {
    const serialized = written()
    if (serialized === undefined) return undefined
    if (decoded?.serialized !== serialized) decoded = {serialized, value: input.deserialize(serialized)}
    return decoded.value
  }

  return {setStore, init, flush, state: persistState, ready, last}
}
