import {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import type {BrowserTabId} from '@conciv/types/chat-types'
import {SECRET_KEY} from '@conciv/types/secret-key'

const URL_MAX = BrowserTab.shape.url.maxLength ?? Number.POSITIVE_INFINITY

const TITLE_MAX = BrowserTab.shape.title.maxLength ?? Number.POSITIVE_INFINITY

const TAB_EVENTS = ['focus', 'blur']

const DOCUMENT_FOCUS_EVENTS = ['focusin', 'focusout']

type RedactUrl = (href: string) => string

export type BrowserPage = {
  readonly page: () => BrowserTab
  readonly redactUrls: (entry: RedactUrl) => () => void
  readonly onChange: (report: (page: BrowserTab) => void, signal: AbortSignal) => void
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

function pageChanged(sent: BrowserTab, next: BrowserTab): boolean {
  if (sent.id !== next.id || sent.url !== next.url || sent.title !== next.title || sent.visible !== next.visible)
    return true
  return next.focused && !sent.focused
}

export function createBrowserPage(tab: BrowserTabId): BrowserPage {
  const redactors: RedactUrl[] = []
  const page = (): BrowserTab => ({
    id: tab,
    url: redactors.reduce((url, entry) => entry(url), redactedUrl(location.href)).slice(0, URL_MAX),
    title: document.title.slice(0, TITLE_MAX),
    focused: document.hasFocus(),
    visible: document.visibilityState === 'visible',
  })
  return {
    page,
    redactUrls: (entry) => {
      redactors.push(entry)
      return () => {
        const at = redactors.indexOf(entry)
        if (at >= 0) redactors.splice(at, 1)
      }
    },
    onChange: (report, signal) => {
      const sent = {page: page()}
      reportBrowserTabChanges(() => {
        const next = page()
        if (!pageChanged(sent.page, next)) return
        sent.page = next
        report(next)
      }, signal)
    },
  }
}
