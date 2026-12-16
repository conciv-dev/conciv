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

const STATE_RETRY = {
  retry: STATE_RETRIES,
  retryDelay: ({attempt}: {attempt: number}) => STATE_RETRY_MS * 2 ** (attempt - 1),
  shouldRetry: ({error}: {error: unknown}) => readCode(error) === 'UNAVAILABLE' || isEngineUnreachable(error),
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
    const open = tabOpen(input)
    outbound.turn = outbound.turn
      .then(() => input.client.tabs.state(open, {signal, context: STATE_RETRY}))
      .then(
        () => undefined,
        (cause: unknown) => {
          if (!signal.aborted) log.warn({message: 'reporting the browser tab failed', action: 'browser tab', cause})
        },
      )
  }
  const held = (): Promise<unknown> =>
    input.client.tabs.open(tabOpen(input), {signal}).catch(async (cause: unknown) => {
      if (!isEngineUnreachable(cause) || signal.aborted) throw cause
      await new Promise((resolve) =>
        AbortSignal.any([signal, AbortSignal.timeout(REOPEN_MS)]).addEventListener('abort', resolve, {once: true}),
      )
      return held()
    })
  reportBrowserTabChanges(report, signal)
  held().catch((cause: unknown) => {
    const code = readCode(cause)
    if (code === 'NOT_FOUND') return
    if (code === 'UNAVAILABLE') return input.refused(REFUSED)
    if (!signal.aborted) log.warn({message: 'the browser tab could not open', action: 'browser tab', cause})
  })
  return {report}
}
