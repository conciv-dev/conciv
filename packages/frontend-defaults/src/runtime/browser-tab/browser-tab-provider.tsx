import type {EvlogError} from 'evlog'
import {usePlatform} from '../../app/platform.js'
import type {ClaimedTab} from './tab-claim-machine.js'
import {useSetupErrors} from '../../app/setup-errors.js'
import {claimBrowserTab, tabIdKey} from './tab-claim.js'
import type {WebStorage} from '@internal/storage-history'
import {causeFrom, persistenceErrors} from '@conciv/errors'
import {createBrowserTabId} from '@conciv/types/chat-types'
import {createSimpleContext} from '@conciv/frontend-plugin-api'
import type {WidgetId} from '@conciv/protocol/schema/browser-tab'
import {readSessionStorage} from '../persistence/session-storage.js'
import {createResource, type JSX, onCleanup, type ParentProps, Show, untrack} from 'solid-js'

function openTabStorage(widget: WidgetId, report: (error: EvlogError) => void): WebStorage | undefined {
  try {
    return readSessionStorage()
  } catch (cause) {
    report(persistenceErrors.NOT_READ({key: tabIdKey(widget), ...causeFrom(cause)}))
    return undefined
  }
}

const {use: useBrowserTab, provider: ClaimedTabProvider} = createSimpleContext({
  name: 'BrowserTab',
  init: (props: {value: ClaimedTab}) => untrack(() => props.value),
})

export {useBrowserTab}

export function BrowserTabProvider(props: ParentProps): JSX.Element {
  const platform = usePlatform()
  const {report} = useSetupErrors()
  const claiming = new AbortController()
  onCleanup(() => claiming.abort())
  const [claimed] = createResource(() =>
    platform.tab === 'claim'
      ? claimBrowserTab({
          widget: platform.id,
          storage: openTabStorage(platform.id, report),
          locks: typeof navigator === 'undefined' ? undefined : navigator.locks,
          signal: claiming.signal,
          report,
        })
      : {tab: createBrowserTabId(), persist: false},
  )
  return (
    <Show when={claimed()} keyed>
      {(claim) => <ClaimedTabProvider value={claim}>{props.children}</ClaimedTabProvider>}
    </Show>
  )
}
