import {Show, createResource, onCleanup, untrack, type JSX, type ParentProps} from 'solid-js'
import {createStore, produce} from 'solid-js/store'
import type {EvlogError} from 'evlog'
import {causeFrom, persistenceErrors} from '@conciv/errors'
import {BrowserTab, type WidgetId} from '@conciv/protocol/schema/browser-tab'
import {createBrowserTabId} from '@conciv/types/chat-types'
import {SECRET_KEY} from '@conciv/types/secret-key'
import type {WebStorage} from '@internal/storage-history'
import {createSimpleContext} from '../../app/simple-context.js'
import {usePlatform} from '../../app/platform.js'
import {useSetupErrors} from '../../app/setup-errors.js'
import {readSessionStorage} from '../persistence/session-storage.js'
import {claimBrowserTab, tabIdKey} from './tab-claim.js'
import type {ClaimedTab} from './tab-claim-machine.js'

const URL_MAX = BrowserTab.shape.url.maxLength ?? Number.POSITIVE_INFINITY

const TITLE_MAX = BrowserTab.shape.title.maxLength ?? Number.POSITIVE_INFINITY

const TAB_EVENTS = ['focus', 'blur']

const DOCUMENT_FOCUS_EVENTS = ['focusin', 'focusout']

type RedactUrl = (href: string) => string

function openTabStorage(widget: WidgetId, report: (error: EvlogError) => void): WebStorage | undefined {
  try {
    return readSessionStorage()
  } catch (cause) {
    report(persistenceErrors.NOT_READ({key: tabIdKey(widget), ...causeFrom(cause)}))
    return undefined
  }
}

function redactedPairs(text: string): string {
  const pairs = [...new URLSearchParams(text.slice(1))]
  if (!pairs.some(([key]) => SECRET_KEY.test(key))) return text
  return new URLSearchParams(pairs.map(([key, value]) => [key, SECRET_KEY.test(key) ? '[redacted]' : value])).toString()
}

function redactedUrl(href: string): string {
  const url = new URL(href)
  url.username = ''
  url.password = ''
  url.search = redactedPairs(url.search)
  url.hash = redactedPairs(url.hash)
  return url.href
}

function reportRouteChanges(report: () => void, signal: AbortSignal) {
  if (typeof navigation === 'undefined') return
  navigation.addEventListener('currententrychange', report, {signal})
}

export function reportBrowserTabChanges(report: () => void, signal: AbortSignal) {
  TAB_EVENTS.forEach((type) => window.addEventListener(type, report, {signal}))
  document.addEventListener('visibilitychange', report, {signal})
  reportRouteChanges(report, signal)
  const last = {title: document.title, focused: document.hasFocus()}
  const reportFocusChange = () => {
    if (document.hasFocus() === last.focused) return
    last.focused = document.hasFocus()
    report()
  }
  DOCUMENT_FOCUS_EVENTS.forEach((type) => document.addEventListener(type, reportFocusChange, {signal}))
  const titles = new MutationObserver(() => {
    if (document.title === last.title) return
    last.title = document.title
    report()
  })

  titles.observe(document.head, {childList: true, subtree: true, characterData: true})
  signal.addEventListener('abort', () => titles.disconnect(), {once: true})
}

const {use: useBrowserTab, provider: ClaimedTabProvider} = createSimpleContext({
  name: 'BrowserTab',
  init: (props: {value: ClaimedTab}) => {
    const claim = untrack(() => props.value)
    const [redactors, setRedactors] = createStore<{entries: RedactUrl[]}>({entries: []})
    const redact = (href: string) =>
      untrack(() => redactors.entries.reduce((url, entry) => entry(url), redactedUrl(href)))
    return {
      ...claim,
      page: (): BrowserTab => ({
        id: claim.tab,
        url: redact(location.href).slice(0, URL_MAX),
        title: document.title.slice(0, TITLE_MAX),
        focused: document.hasFocus(),
        visible: document.visibilityState === 'visible',
      }),
      redactUrls: (entry: RedactUrl) => {
        setRedactors('entries', (entries) => [...entries, entry])
        return () =>
          setRedactors(
            produce((held) => {
              const at = held.entries.indexOf(entry)
              if (at >= 0) held.entries.splice(at, 1)
            }),
          )
      },
    }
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
