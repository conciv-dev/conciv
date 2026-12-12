import {createResource, onCleanup, type Accessor} from 'solid-js'
import type {Log} from 'evlog'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {BrowserTabId, type WidgetId} from '@conciv/protocol/schema/browser-tab'
import {readSessionStorage} from '../persistence/session-storage.js'
import {claimBrowserTab, type ClaimedTab} from './tab-claim.js'

function tabStorage(log: Log): Storage | undefined {
  try {
    return readSessionStorage()
  } catch (error) {
    log.warn({message: 'the browser tab id could not be read', action: 'persistence', error})
    return undefined
  }
}

export function createBrowserTabClaim(widget: WidgetId | undefined): Accessor<ClaimedTab | undefined> {
  const log = useLog()
  const owner = new AbortController()
  onCleanup(() => owner.abort())
  const [claim] = createResource((): ClaimedTab | Promise<ClaimedTab> =>
    widget === undefined
      ? {tab: BrowserTabId.parse(`tab_${crypto.randomUUID()}`), persist: false}
      : claimBrowserTab({widget, storage: tabStorage(log), locks: navigator.locks, log}, owner.signal),
  )
  return claim
}
