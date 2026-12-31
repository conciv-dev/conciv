import {Debouncer} from '@tanstack/pacer'
import {onlineManager} from '@tanstack/query-core'
import {isEngineUnreachable} from './engine-unreachable.js'
import type {EngineConnection} from './engine-connection.js'
import {type Accessor, createEffect, createSignal, onCleanup} from 'solid-js'
import {defaultEngineConnectionTimings} from './engine-connection-machine.js'

export function isReachabilityError(error: unknown): boolean {
  return isEngineUnreachable(error)
}

export function setupEngineReachability(connection: EngineConnection): () => void {
  const unsubscribe = connection.subscribeReachability((online) => onlineManager.setOnline(online))
  return () => {
    unsubscribe()
    onlineManager.setOnline(navigator.onLine)
  }
}

export function engineOnline(): Accessor<boolean> {
  const [online, setOnline] = createSignal(onlineManager.isOnline())
  onCleanup(onlineManager.subscribe(setOnline))
  return online
}

export function sustainedEngineOffline(graceMs = defaultEngineConnectionTimings.offlineGraceMs): Accessor<boolean> {
  const online = engineOnline()
  const [sustained, setSustained] = createSignal(false)
  const offlineDebouncer = new Debouncer(() => setSustained(true), {wait: graceMs})
  createEffect(() => {
    if (online()) {
      offlineDebouncer.cancel()
      setSustained(false)
      return
    }
    offlineDebouncer.maybeExecute()
  })
  onCleanup(() => offlineDebouncer.cancel())
  return sustained
}
