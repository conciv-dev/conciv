import {Show, createResource, onCleanup, untrack, type JSX, type ParentProps} from 'solid-js'
import type {Log} from 'evlog'
import {useLog} from '@conciv/frontend-plugin-api/host'
import type {WebStorage} from '@internal/storage-history'
import {createSimpleContext} from '../../app/simple-context.js'
import {usePlatform} from '../../app/platform.js'
import {readSessionStorage} from '../persistence/session-storage.js'
import {claimBrowserTab, freshTabId} from './tab-claim.js'
import type {ClaimedTab} from './tab-claim-machine.js'

function openTabStorage(log: Pick<Log, 'warn'>): WebStorage | undefined {
  try {
    return readSessionStorage()
  } catch (cause) {
    log.warn({message: 'the browser tab storage could not be opened', action: 'persistence', cause})
    return undefined
  }
}

const {use: useBrowserTab, provider: ClaimedTabProvider} = createSimpleContext({
  name: 'BrowserTab',
  init: (props: {value: ClaimedTab}) => untrack(() => props.value),
})

export {useBrowserTab}

export function BrowserTabProvider(props: ParentProps): JSX.Element {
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
  return (
    <Show when={claimed()} keyed>
      {(claim) => <ClaimedTabProvider value={claim}>{props.children}</ClaimedTabProvider>}
    </Show>
  )
}
