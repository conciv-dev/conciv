import {createResource, onCleanup} from 'solid-js'
import type {Log} from 'evlog'
import {useLog} from '@conciv/frontend-plugin-api/host'
import type {WebStorage} from '@internal/storage-history'
import {createSimpleContext} from '../../app/simple-context.js'
import {usePlatform} from '../../app/platform.js'
import {readSessionStorage} from '../persistence/session-storage.js'
import {claimBrowserTab, freshTabId} from './tab-claim.js'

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
  init: () => {
    const log = useLog()
    const platform = usePlatform()
    const claiming = new AbortController()
    onCleanup(() => claiming.abort())
    const [claimed] = createResource(() =>
      platform.navigation === 'stored'
        ? claimBrowserTab({
            widget: platform.id,
            storage: openTabStorage(log),
            locks: typeof navigator === 'undefined' ? undefined : navigator.locks,
            signal: claiming.signal,
            log,
          })
        : {tab: freshTabId(), persist: false},
    )
    return {
      ready: () => claimed.state === 'ready',
      get tab() {
        return claimed()!.tab
      },
      get persist() {
        return claimed()!.persist
      },
    }
  },
})
