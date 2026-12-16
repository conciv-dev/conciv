import {Log} from '@internal/log'
import {Cause, Duration, Effect, Queue, Schedule, Semaphore, Stream} from 'effect'
import {observable} from 'solid-js'
import {z} from 'zod'
import {isEngineUnreachable, type ConcivClient} from '@conciv/client'
import {createEffectClient} from '@orpc/effect'
import {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import type {BrowserTabId} from '@conciv/types/chat-types'
import {SECRET_KEY} from '@conciv/types/secret-key'

type OpenBrowserTab = {
  readonly client: Pick<ConcivClient, 'tabs'>
  readonly sessionIds: () => readonly string[]
  readonly browserTab: {readonly id: BrowserTabId; readonly connectionId: string}
  readonly redact: (href: string) => string
  readonly refused: (title: string) => void
}

const TAB_EVENTS = ['focus', 'blur']

const URL_MAX = BrowserTab.shape.url.maxLength ?? Number.POSITIVE_INFINITY

const TITLE_MAX = BrowserTab.shape.title.maxLength ?? Number.POSITIVE_INFINITY

const REFUSED = 'This page couldn’t open in this session. Reload the page or start a new session.'

const STATE_RETRY = Schedule.max([Schedule.exponential(Duration.millis(250)), Schedule.recurs(6)])

const REOPEN = Schedule.spaced(Duration.millis(250))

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

function shownChanges(sessionIds: () => readonly string[]) {
  return Stream.callback<readonly string[]>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => observable(sessionIds).subscribe((shown) => Queue.offerUnsafe(queue, shown))),
      (subscription) => Effect.sync(() => subscription.unsubscribe()),
    ),
  ).pipe(Stream.drop(1))
}

const scopedSignal = Effect.acquireRelease(
  Effect.sync(() => new AbortController()),
  (controller) => Effect.sync(() => controller.abort()),
).pipe(Effect.map((controller) => controller.signal))

function held(input: OpenBrowserTab, signal: AbortSignal): Effect.Effect<void, unknown> {
  const opened = Effect.suspend(() =>
    createEffectClient(input.client.tabs).open(
      {
        sessionIds: [...input.sessionIds()],
        connectionId: input.browserTab.connectionId,
        tab: readBrowserTab(input.browserTab.id, input.redact),
      },
      {signal},
    ),
  )
  return opened.pipe(
    Effect.retry({schedule: REOPEN, while: isEngineUnreachable}),
    Effect.asVoid,
    Effect.catchIf(
      (cause) => readCode(cause) === 'NOT_FOUND',
      () => Stream.runHead(shownChanges(input.sessionIds)).pipe(Effect.andThen(held(input, signal))),
    ),
    Effect.catchIf(
      (cause) => readCode(cause) === 'UNAVAILABLE',
      () => Effect.sync(() => input.refused(REFUSED)),
    ),
  )
}

function reported(input: OpenBrowserTab, signal: AbortSignal) {
  return createEffectClient(input.client.tabs)
    .state(
      {
        sessionIds: [...input.sessionIds()],
        connectionId: input.browserTab.connectionId,
        tab: readBrowserTab(input.browserTab.id, input.redact),
      },
      {signal},
    )
    .pipe(
      Effect.retry({schedule: STATE_RETRY, while: (cause) => readCode(cause) === 'UNAVAILABLE'}),
      Effect.catch((cause) =>
        signal.aborted ? Effect.void : Log.warn('reporting the browser tab failed', {action: 'browser tab', cause}),
      ),
      Effect.asVoid,
    )
}

export const openBrowserTab = Effect.fn('BrowserTab.open')(function* (input: OpenBrowserTab) {
  const signal = yield* scopedSignal
  const outbound = yield* Semaphore.make(1)
  const runDetached = Effect.runForkWith(yield* Effect.context<never>())
  const report = () => void runDetached(outbound.withPermit(reported(input, signal)))
  reportBrowserTabChanges(report, signal)
  yield* shownChanges(input.sessionIds).pipe(
    Stream.runForEach(() => Effect.sync(report)),
    Effect.forkScoped,
  )
  yield* held(input, signal).pipe(
    Effect.catchCause((cause) =>
      Cause.hasInterruptsOnly(cause) || signal.aborted
        ? Effect.void
        : Log.warn('the browser tab could not open', {action: 'browser tab', cause: Cause.pretty(cause)}),
    ),
    Effect.forkScoped,
  )
})
