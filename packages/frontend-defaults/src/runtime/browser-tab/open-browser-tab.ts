import type {Log} from 'evlog'
import {z} from 'zod'
import {isEngineUnreachable, type ConcivClient} from '@conciv/client'
import {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import type {BrowserTabId} from '@conciv/types/chat-types'
import {SECRET_KEY} from '@conciv/types/secret-key'

type OpenBrowserTab = {
  readonly client: Pick<ConcivClient, 'tabs'>
  readonly sessionId: string | undefined
  readonly browserTab: {readonly id: BrowserTabId; readonly connectionId: string}
  readonly redact: (href: string) => string
  readonly refused: (title: string) => void
  readonly log: Log
  readonly signal: AbortSignal
}

const TAB_EVENTS = ['focus', 'blur']

const URL_MAX = BrowserTab.shape.url.maxLength ?? Number.POSITIVE_INFINITY

const TITLE_MAX = BrowserTab.shape.title.maxLength ?? Number.POSITIVE_INFINITY

const REFUSED = 'This page couldn’t open in this session. Reload the page or start a new session.'

const STATE_RETRY_MS = 250

const STATE_RETRIES = 6

const REOPEN_MS = 250

const RpcCode = z.object({code: z.string()})

function readCode(cause: unknown) {
  return RpcCode.safeParse(cause).data?.code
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

export function readBrowserTab(id: BrowserTabId, redact: (href: string) => string): BrowserTab {
  return {
    id,
    url: redact(redactedUrl(location.href)).slice(0, URL_MAX),
    title: document.title.slice(0, TITLE_MAX),
    focused: document.hasFocus(),
    visible: document.visibilityState === 'visible',
  }
}

function reportRouteChanges(report: () => void, signal: AbortSignal) {
  if (typeof navigation === 'undefined') return
  navigation.addEventListener('currententrychange', report, {signal})
}

const DOCUMENT_FOCUS_EVENTS = ['focusin', 'focusout']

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

function waited(ms: number, signal: AbortSignal) {
  return new Promise((resolve) =>
    AbortSignal.any([signal, AbortSignal.timeout(ms)]).addEventListener('abort', resolve, {once: true}),
  )
}

function tabOpen(input: OpenBrowserTab) {
  return {
    sessionId: input.sessionId,
    connectionId: input.browserTab.connectionId,
    tab: readBrowserTab(input.browserTab.id, input.redact),
  }
}

export function openBrowserTab(input: OpenBrowserTab) {
  const {signal, log} = input
  const outbound = {turn: Promise.resolve()}
  const report = () => {
    outbound.turn = outbound.turn
      .then(async () => {
        for (let attempt = 0; !signal.aborted; attempt += 1) {
          try {
            return await input.client.tabs.state(tabOpen(input), {signal})
          } catch (cause) {
            if (readCode(cause) !== 'UNAVAILABLE' || attempt === STATE_RETRIES || signal.aborted) throw cause
            await waited(STATE_RETRY_MS * 2 ** attempt, signal)
          }
        }
      })
      .then(
        () => undefined,
        (cause: unknown) => {
          if (!signal.aborted) log.warn({message: 'reporting the browser tab failed', action: 'browser tab', cause})
        },
      )
  }
  const held = async () => {
    while (!signal.aborted) {
      try {
        return await input.client.tabs.open(tabOpen(input), {signal, context: {retry: 0}})
      } catch (cause) {
        if (!isEngineUnreachable(cause) || signal.aborted) throw cause
        await waited(REOPEN_MS, signal)
      }
    }
  }
  reportBrowserTabChanges(report, signal)
  held().catch((cause: unknown) => {
    if (signal.aborted) return
    const code = readCode(cause)
    if (code === 'NOT_FOUND') return
    if (code === 'UNAVAILABLE') return input.refused(REFUSED)
    log.warn({message: 'the browser tab could not open', action: 'browser tab', cause})
  })
}
