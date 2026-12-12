import type {PageOpener} from './schema/browser-tab.js'

export const MAGIC_LINK_PARAM = 'conciv_otp'

export const MAGIC_LINK_OPENER_PARAM = 'conciv_opener'

export type LinkCode = {code: string; opener: PageOpener}

type LinkFragment = {route: string; params: URLSearchParams}

function readFragment(url: URL): LinkFragment {
  const fragment = url.hash.replace(/^#/, '')
  const query = fragment.indexOf('?')
  if (query >= 0) return {route: fragment.slice(0, query), params: new URLSearchParams(fragment.slice(query + 1))}
  if (fragment.includes('=')) return {route: '', params: new URLSearchParams(fragment)}
  return {route: fragment, params: new URLSearchParams()}
}

function writeFragment(url: URL, fragment: LinkFragment): string {
  const query = fragment.params.toString()
  url.hash = fragment.route === '' || query === '' ? `${fragment.route}${query}` : `${fragment.route}?${query}`
  return url.href
}

export function magicLinkUrl(pageUrl: string, link: LinkCode): string {
  const url = new URL(pageUrl)
  const fragment = readFragment(url)
  fragment.params.set(MAGIC_LINK_PARAM, link.code)
  fragment.params.delete(MAGIC_LINK_OPENER_PARAM)
  if (link.opener === 'agent') fragment.params.set(MAGIC_LINK_OPENER_PARAM, link.opener)
  return writeFragment(url, fragment)
}

export function takeMagicLinkCode(href: string): (LinkCode & {href: string}) | undefined {
  const url = new URL(href)
  const fragment = readFragment(url)
  const code = fragment.params.get(MAGIC_LINK_PARAM)
  if (!code) return undefined
  const opener: PageOpener = fragment.params.get(MAGIC_LINK_OPENER_PARAM) === 'agent' ? 'agent' : 'user'
  fragment.params.delete(MAGIC_LINK_PARAM)
  fragment.params.delete(MAGIC_LINK_OPENER_PARAM)
  return {code, opener, href: writeFragment(url, fragment)}
}
