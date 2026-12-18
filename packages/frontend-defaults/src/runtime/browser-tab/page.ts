import {MAGIC_LINK_PARAM} from '@conciv/protocol/magic-link'
import {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import type {BrowserTabId} from '@conciv/types/chat-types'
import {SECRET_KEY} from '@conciv/types/secret-key'

const URL_MAX = BrowserTab.shape.url.maxLength ?? Number.POSITIVE_INFINITY

const TITLE_MAX = BrowserTab.shape.title.maxLength ?? Number.POSITIVE_INFINITY

const TAB_EVENTS = ['focus', 'blur']

const DOCUMENT_FOCUS_EVENTS = ['focusin', 'focusout']

type RedactUrl = (href: string) => string

type RedactUrls = () => readonly RedactUrl[]

export type BrowserPage = {
  readonly page: () => BrowserTab
  readonly redactUrls: (source: RedactUrls) => () => void
  readonly onChange: (report: (page: BrowserTab) => void, signal: AbortSignal) => void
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
  return sent.url !== next.url || sent.title !== next.title || sent.visible !== next.visible
}

export function createBrowserPage(tab: BrowserTabId): BrowserPage {
  const sources: RedactUrls[] = []
  const page = (): BrowserTab => {
    const redactors = sources.flatMap((source) => source())
    return {
      id: tab,
      url: (redactors.length === 0
        ? new URL(location.href).origin
        : redactors.reduce((url, redact) => redact(url), redactedUrl(location.href))
      ).slice(0, URL_MAX),
      title: document.title.slice(0, TITLE_MAX),
      focused: document.hasFocus(),
      visible: document.visibilityState === 'visible',
    }
  }
  const watch = {sent: page(), focused: document.hasFocus(), report: (_next: BrowserTab): void => undefined}
  const reportChange = (): void => {
    const next = page()
    const gained = next.focused && !watch.focused
    watch.focused = next.focused
    if (!gained && !pageChanged(watch.sent, next)) return
    watch.sent = next
    watch.report(next)
  }
  return {
    page,
    redactUrls: (source) => {
      sources.push(source)
      reportChange()
      return () => {
        const at = sources.indexOf(source)
        if (at >= 0) sources.splice(at, 1)
        reportChange()
      }
    },
    onChange: (report, signal) => {
      watch.report = report
      reportBrowserTabChanges(reportChange, signal)
    },
  }
}
