import type {Log} from 'evlog'
import {from} from 'solid-js'

import {causeFrom, tryItErrors} from './errors/errors.js'

declare global {
  interface Permissions {
    query(descriptor: {name: 'local-network-access'}): Promise<PermissionStatus>
  }
}

export type LocalNetworkAccessState = 'unknown' | 'unsupported' | PermissionState

export function localNetworkAccess(log: Log) {
  return from<LocalNetworkAccessState>((set) => {
    const controller = new AbortController()
    async function observe() {
      let status: PermissionStatus
      try {
        status = await navigator.permissions.query({name: 'local-network-access'})
      } catch (cause) {
        if (controller.signal.aborted) return
        const error = tryItErrors.PERMISSION_UNSUPPORTED(causeFrom(cause))
        log.warn({message: error.message, action: 'try-it', error})
        set('unsupported')
        return
      }
      if (controller.signal.aborted) return
      const update = () => set(status.state)
      status.addEventListener('change', update, {signal: controller.signal})
      update()
    }
    void observe()
    return () => controller.abort()
  }, 'unknown')
}
