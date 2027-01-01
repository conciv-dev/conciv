import {createStore} from 'solid-js/store'
import {type Accessor, createEffect, onCleanup, untrack} from 'solid-js'

import type {TrustStatus} from '@conciv/client'
import {createKeyed} from '@conciv/frontend-plugin-api'
import {setupEngineReachability} from '@conciv/client/solid'
import {CONNECTION_CHANGED_EVENT, type WidgetConnectionChangedDetail} from '@conciv/types/event-bus'

import {createEngineReachability, engineLock} from './reachability.js'
import {type ConnectedEngine, hostEvents, type Platform} from './platform.js'

type ConnectionStatusOptions = {
  readonly engine: Accessor<ConnectedEngine | undefined>
  readonly servers: boolean
  readonly platform: Platform
}

export function createConnectionStatus({engine, servers, platform}: ConnectionStatusOptions) {
  const [trust, setTrust] = createStore<{status: TrustStatus | undefined}>({status: undefined})
  createKeyed(
    () => engine()?.connection,
    (connection) => {
      onCleanup(setupEngineReachability(connection))
      setTrust('status', connection.trust.status())
      onCleanup(connection.trust.subscribe((next) => setTrust('status', next)))
    },
    {otherwise: () => setTrust('status', undefined)},
  )
  const status = (): TrustStatus | undefined => trust.status
  const connected = (): boolean => {
    if (servers) return engine() !== undefined
    const current = status()
    return current === 'trusted' || current === 'unreachable'
  }
  createEffect(() => {
    const detail: WidgetConnectionChangedDetail = {widget: platform.id, connected: connected()}
    hostEvents(platform.host).dispatchEvent(
      new CustomEvent(CONNECTION_CHANGED_EVENT, {detail, bubbles: true, composed: true}),
    )
  })
  return {
    status,
    connected,
    locked: (): boolean => engineLock(untrack(status)) !== null,
    reachability: createEngineReachability(status, platform.timings?.engine),
  }
}
