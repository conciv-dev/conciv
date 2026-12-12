export const MAGIC_LINK_PARAM = 'conciv_otp'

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

export function magicLinkUrl(pageUrl: string, code: string): string {
  const url = new URL(pageUrl)
  const fragment = readFragment(url)
  fragment.params.set(MAGIC_LINK_PARAM, code)
  return writeFragment(url, fragment)
}

export function takeMagicLinkCode(href: string): {code: string; href: string} | undefined {
  const url = new URL(href)
  const fragment = readFragment(url)
  const code = fragment.params.get(MAGIC_LINK_PARAM)
  if (!code) return undefined
  fragment.params.delete(MAGIC_LINK_PARAM)
  return {code, href: writeFragment(url, fragment)}
}
