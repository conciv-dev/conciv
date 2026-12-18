import {createMemo, onCleanup, untrack, type Accessor} from 'solid-js'
import {createWritableMemo} from '@solid-primitives/memo'
import {MAGIC_LINK_PARAM} from '@conciv/protocol/magic-link'
import {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import type {BrowserTabId} from '@conciv/types/chat-types'
import {SECRET_KEY} from '@conciv/types/secret-key'
import type {HostPage} from '../../app/platform.js'

const URL_MAX = BrowserTab.shape.url.maxLength ?? Number.POSITIVE_INFINITY

const TITLE_MAX = BrowserTab.shape.title.maxLength ?? Number.POSITIVE_INFINITY

type RedactUrl = (href: string) => string

type Gained = {readonly gains: number; readonly focused: boolean}

type Shown = {readonly gains: number; readonly tab: BrowserTab}

type BrowserPage = {
  readonly page: () => BrowserTab
  readonly reported: Accessor<BrowserTab>
  readonly redactUrls: (redactors: readonly RedactUrl[]) => () => void
}

function redactedPairs(text: string): string {
  const pairs = [...new URLSearchParams(text.slice(1))]
  if (!pairs.some(([key]) => key === MAGIC_LINK_PARAM || SECRET_KEY.test(key))) return text
  const kept = pairs.filter(([key]) => key !== MAGIC_LINK_PARAM)
  return new URLSearchParams(kept.map(([key, value]) => [key, SECRET_KEY.test(key) ? '[redacted]' : value])).toString()
}

function redactedUrl(href: string): string {
  const url = new URL(href)
  url.username = ''
  url.password = ''
  url.search = redactedPairs(url.search)
  url.hash = redactedPairs(url.hash)
  return url.href
}

function shownUrl(href: string, redactors: readonly RedactUrl[]): string {
  if (redactors.length === 0) return new URL(href).origin
  return redactors.reduce((url, redact) => redact(url), redactedUrl(href))
}

function keptByTheEngine(sent: Shown, next: Shown): boolean {
  if (sent.gains !== next.gains) return false
  return sent.tab.url === next.tab.url && sent.tab.title === next.tab.title && sent.tab.visible === next.tab.visible
}

export function createBrowserPage(tab: BrowserTabId, host: HostPage): BrowserPage {
  const watching = new AbortController()
  onCleanup(() => watching.abort())
  const [sensed, sense] = createWritableMemo(host.read)
  host.watch(() => void sense(host.read()), watching.signal)
  const [contributed, contribute] = createWritableMemo<readonly (readonly RedactUrl[])[]>(() => [])
  const gained = createMemo<Gained>(
    (previous) => {
      const focused = sensed().focused
      return {gains: previous.gains + (focused && !previous.focused ? 1 : 0), focused}
    },
    {gains: 0, focused: false},
  )
  const shown = createMemo<Shown, undefined>(
    () => {
      const current = sensed()
      return {
        gains: gained().gains,
        tab: {
          id: tab,
          url: shownUrl(current.url, contributed().flat()).slice(0, URL_MAX),
          title: current.title.slice(0, TITLE_MAX),
          focused: current.focused,
          visible: current.visible,
        },
      }
    },
    undefined,
    {equals: keptByTheEngine},
  )
  return {
    page: () => untrack(shown).tab,
    reported: () => shown().tab,
    redactUrls: (redactors) => {
      contribute((held) => [...held, redactors])
      return () => contribute((held) => held.filter((entries) => entries !== redactors))
    },
  }
}
