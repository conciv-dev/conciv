import {createMemo, createSignal, type Accessor} from 'solid-js'
import {MAGIC_LINK_PARAM} from '@conciv/protocol/magic-link'
import {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import type {BrowserTabId} from '@conciv/types/chat-types'
import {SECRET_KEY} from '@conciv/types/secret-key'
import type {HostPage} from '../../app/platform.js'

const URL_MAX = BrowserTab.shape.url.maxLength ?? Number.POSITIVE_INFINITY

const TITLE_MAX = BrowserTab.shape.title.maxLength ?? Number.POSITIVE_INFINITY

type RedactUrl = (href: string) => string

export type BrowserPage = {
  readonly page: Accessor<BrowserTab>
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

function samePage(sent: BrowserTab, next: BrowserTab): boolean {
  if (sent.url !== next.url || sent.title !== next.title) return false
  return sent.visible === next.visible && sent.focused === next.focused
}

export function keptByTheEngine(sent: BrowserTab, next: BrowserTab): boolean {
  if (sent.url !== next.url || sent.title !== next.title || sent.visible !== next.visible) return true
  return next.focused && !sent.focused
}

export function createBrowserPage(tab: BrowserTabId, host: HostPage): BrowserPage {
  const [contributed, contribute] = createSignal<readonly (readonly RedactUrl[])[]>([])
  const page = createMemo<BrowserTab, undefined>(
    () => {
      const current = host()
      return {
        id: tab,
        url: shownUrl(current.url, contributed().flat()).slice(0, URL_MAX),
        title: current.title.slice(0, TITLE_MAX),
        focused: current.focused,
        visible: current.visible,
      }
    },
    undefined,
    {equals: samePage},
  )
  return {
    page,
    redactUrls: (redactors) => {
      contribute((held) => [...held, redactors])
      return () => contribute((held) => held.filter((entries) => entries !== redactors))
    },
  }
}
