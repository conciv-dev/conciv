import {createResource, onCleanup} from 'solid-js'
import type {Log} from 'evlog'
import {widgetErrors} from '@conciv/errors'
import type {WidgetId} from '@conciv/protocol/schema/browser-tab'
import {useLog} from '@conciv/frontend-plugin-api/host'
import type {WebStorage} from '@internal/storage-history'
import {createSimpleContext} from '../../app/simple-context.js'
import {readSessionStorage} from '../persistence/session-storage.js'
import {claimBrowserTab, type ClaimedTab} from './tab-claim.js'

function openTabStorage(log: Pick<Log, 'warn'>): WebStorage | undefined {
  try {
    return readSessionStorage()
  } catch (cause) {
    log.warn({message: 'the browser tab storage could not be opened', action: 'persistence', cause})
    return undefined
  }
}

export const {provider: BrowserTabProvider, use: useBrowserTab} = createSimpleContext({
  name: 'BrowserTab',
  gate: true,
  init: (props: {widget: WidgetId | undefined}) => {
    const log = useLog()
    const claiming = new AbortController()
    onCleanup(() => claiming.abort())
    const [claimed] = createResource(() =>
      claimBrowserTab({
        widget: props.widget,
        storage: openTabStorage(log),
        locks: typeof navigator === 'undefined' ? undefined : navigator.locks,
        signal: claiming.signal,
        log,
      }),
    )
    const read = (): ClaimedTab => {
      const value = claimed()
      if (value === undefined) throw widgetErrors.OUTSIDE_PROVIDER({hook: 'useBrowserTab', provider: 'a claimed tab'})
      return value
    }
    return {
      ready: () => claimed.state === 'ready',
      get tab() {
        return read().tab
      },
      get persist() {
        return read().persist
      },
    }
  },
})
