import {createMemo, type Accessor} from 'solid-js'
import {MAGIC_LINK_PARAM} from '@conciv/protocol/magic-link'
import {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import type {BrowserTabId} from '@conciv/types/chat-types'
import {SECRET_KEY} from '@conciv/types/secret-key'
import type {HostPage} from '../../app/platform.js'
import type {RedactUrl} from '../../app/url-redactors-provider.js'

const URL_MAX = BrowserTab.shape.url.maxLength ?? Number.POSITIVE_INFINITY

const TITLE_MAX = BrowserTab.shape.title.maxLength ?? Number.POSITIVE_INFINITY

const REDACTED = encodeURIComponent('[redacted]')

function partKey(part: string): string {
  return part.split('=')[0] ?? ''
}

function redactedFragment(hash: string): string {
  const fragment = hash.replace(/^#/, '')
  const queryAt = fragment.indexOf('?')
  const route = queryAt === -1 ? '' : fragment.slice(0, queryAt + 1)
  const parts = fragment.slice(route.length).split('&')
  const redacted = parts
    .filter((part) => partKey(part) !== MAGIC_LINK_PARAM)
    .map((part) => {
      const key = partKey(part)
      return SECRET_KEY.test(key) ? `${key}=${REDACTED}` : part
    })
  if (redacted.length === parts.length && redacted.every((part, index) => part === parts[index])) return fragment
  const query = redacted.join('&')
  return query === '' ? route.slice(0, -1) : `${route}${query}`
}

function redactedPairs(text: string): string {
  const pairs = [...new URLSearchParams(text)]
  if (!pairs.some(([key]) => key === MAGIC_LINK_PARAM || SECRET_KEY.test(key))) return text
  const kept = pairs.filter(([key]) => key !== MAGIC_LINK_PARAM)
  return new URLSearchParams(kept.map(([key, value]) => [key, SECRET_KEY.test(key) ? '[redacted]' : value])).toString()
}

function redactedUrl(href: string): string {
  const url = new URL(href)
  url.username = ''
  url.password = ''
  url.search = redactedPairs(url.search.slice(1))
  url.hash = redactedFragment(url.hash)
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

export function createBrowserPage(
  tab: BrowserTabId,
  host: HostPage,
  redactors: () => readonly RedactUrl[],
): Accessor<BrowserTab> {
  return createMemo<BrowserTab, undefined>(
    () => {
      const current = host()
      return {
        id: tab,
        url: shownUrl(current.url, redactors()).slice(0, URL_MAX),
        title: current.title.slice(0, TITLE_MAX),
        focused: current.focused,
        visible: current.visible,
      }
    },
    undefined,
    {equals: samePage},
  )
}
