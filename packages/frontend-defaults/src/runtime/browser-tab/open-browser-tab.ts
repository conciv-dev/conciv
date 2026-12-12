import type {Log} from 'evlog'
import {delay} from 'es-toolkit'
import {z} from 'zod'
import {isEngineUnreachable, type ConcivClient} from '@conciv/client'
import {BrowserTab, type BrowserTabId} from '@conciv/protocol/schema/browser-tab'
import {SECRET_KEY} from '@conciv/types/secret-key'

type OpenBrowserTab = {
  readonly client: Pick<ConcivClient, 'tabs' | 'event'>
  readonly sessionId: string
  readonly browserTab: {readonly id: BrowserTabId; readonly connectionId: string}
  readonly redact: (href: string) => string
  readonly refused: (title: string) => void
  readonly signal: AbortSignal
  readonly log: Log
}

const TAB_EVENTS = ['focus', 'blur']

const URL_MAX = BrowserTab.shape.url.maxLength ?? Number.POSITIVE_INFINITY

const TITLE_MAX = BrowserTab.shape.title.maxLength ?? Number.POSITIVE_INFINITY

const REFUSED = 'This page couldn’t open in this session. Reload the page or start a new session.'

const RETRY_MS = 250

const STATE_RETRIES = 6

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

async function retried<T>(
  run: () => Promise<T>,
  waitMs: (cause: unknown, attempt: number) => number | undefined,
  signal: AbortSignal,
  attempt = 1,
): Promise<T> {
  try {
    return await run()
  } catch (cause) {
    const wait = waitMs(cause, attempt)
    if (wait === undefined || signal.aborted) throw cause
    await delay(wait, {signal})
    return retried(run, waitMs, signal, attempt + 1)
  }
}

function tabState(input: OpenBrowserTab) {
  return {
    sessionId: input.sessionId,
    connectionId: input.browserTab.connectionId,
    tab: readBrowserTab(input.browserTab.id, input.redact),
  }
}

async function sessionCreated(input: OpenBrowserTab): Promise<boolean> {
  for await (const event of input.client.event.subscribe({types: ['session.created'], signal: input.signal}))
    if (event.type === 'session.created' && event.data.sessionID === input.sessionId) return true
  return false
}

async function held(input: OpenBrowserTab): Promise<void> {
  const opened = retried(
    () => input.client.tabs.open(tabState(input), {signal: input.signal}),
    (cause) => (isEngineUnreachable(cause) ? RETRY_MS : undefined),
    input.signal,
  ).then(
    () => undefined,
    async (cause: unknown) => {
      if (readCode(cause) !== 'NOT_FOUND') throw cause
      if (await sessionCreated(input)) await held(input)
    },
  )
  await opened.catch((cause: unknown) => {
    if (readCode(cause) !== 'UNAVAILABLE') throw cause
    input.refused(REFUSED)
  })
}

async function reported(input: OpenBrowserTab): Promise<void> {
  await retried(
    () => input.client.tabs.state(tabState(input), {signal: input.signal}),
    (cause, attempt) =>
      readCode(cause) === 'UNAVAILABLE' && attempt <= STATE_RETRIES ? RETRY_MS * 2 ** (attempt - 1) : undefined,
    input.signal,
  ).catch((error: unknown) => {
    if (!input.signal.aborted)
      input.log.warn({message: 'reporting the browser tab failed', action: 'browser tab', error})
  })
}

export function openBrowserTab(input: OpenBrowserTab): void {
  const outbound = {last: Promise.resolve()}
  reportBrowserTabChanges(() => {
    outbound.last = outbound.last.then(() => reported(input))
  }, input.signal)
  held(input).catch((error: unknown) => {
    if (!input.signal.aborted) input.log.warn({message: 'the browser tab could not open', action: 'browser tab', error})
  })
}
