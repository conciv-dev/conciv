import {Show, createResource, onCleanup, untrack, type JSX, type ParentProps} from 'solid-js'
import type {EvlogError} from 'evlog'
import {causeFrom, persistenceErrors} from '@conciv/errors'
import type {WidgetId} from '@conciv/protocol/schema/browser-tab'
import type {WebStorage} from '@internal/storage-history'
import {createSimpleContext} from '../../app/simple-context.js'
import {usePlatform} from '../../app/platform.js'
import {readSessionStorage} from '../persistence/session-storage.js'
import {claimBrowserTab, freshTabId, tabIdKey, type ClaimedTab} from './tab-claim.js'

type TabStorage = {readonly storage: WebStorage | undefined; readonly problems: readonly EvlogError[]}

function openTabStorage(widget: WidgetId): TabStorage {
  try {
    return {storage: readSessionStorage(), problems: []}
  } catch (cause) {
    return {storage: undefined, problems: [persistenceErrors.NOT_READ({key: tabIdKey(widget), ...causeFrom(cause)})]}
  }
}

async function claimTab(widget: WidgetId, signal: AbortSignal): Promise<ClaimedTab> {
  const opened = openTabStorage(widget)
  const claim = await claimBrowserTab({
    widget,
    storage: opened.storage,
    locks: typeof navigator === 'undefined' ? undefined : navigator.locks,
    signal,
  })
  return {...claim, problems: [...opened.problems, ...claim.problems]}
}

const {use: useBrowserTab, provider: ClaimedTabProvider} = createSimpleContext({
  name: 'BrowserTab',
  init: (props: {value: ClaimedTab}) => untrack(() => props.value),
})

export {useBrowserTab}

export function BrowserTabProvider(props: ParentProps): JSX.Element {
  const platform = usePlatform()
  const claiming = new AbortController()
  onCleanup(() => claiming.abort())
  const [claimed] = createResource(() =>
    platform.tab === 'claim'
      ? claimTab(platform.id, claiming.signal)
      : {tab: freshTabId(), persist: false, problems: []},
  )
  return (
    <Show when={claimed()} keyed>
      {(claim) => <ClaimedTabProvider value={claim}>{props.children}</ClaimedTabProvider>}
    </Show>
  )
}
