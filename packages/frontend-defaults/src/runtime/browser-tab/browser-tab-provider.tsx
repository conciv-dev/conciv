import {Show, createResource, onCleanup, untrack, type JSX, type ParentProps} from 'solid-js'
import type {EvlogError} from 'evlog'
import {causeFrom, persistenceErrors} from '@conciv/errors'
import type {WidgetId} from '@conciv/protocol/schema/browser-tab'
import {createBrowserTabId} from '@conciv/types/chat-types'
import type {WebStorage} from '@internal/storage-history'
import {createSimpleContext} from '../../app/simple-context.js'
import {usePlatform} from '../../app/platform.js'
import {useSetupErrors} from '../../app/setup-errors.js'
import {readSessionStorage} from '../persistence/session-storage.js'
import {documentPage} from '../../app/document-page.js'
import {createBrowserPage} from './page.js'
import {claimBrowserTab, tabIdKey} from './tab-claim.js'
import type {ClaimedTab} from './tab-claim-machine.js'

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
  init: (props: {value: ClaimedTab}) => {
    const claim = untrack(() => props.value)
    const {host} = usePlatform()
    return {...claim, ...createBrowserPage(claim.tab, host.page ?? documentPage())}
  },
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
