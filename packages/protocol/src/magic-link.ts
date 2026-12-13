export const MAGIC_LINK_PARAM = 'conciv_otp'

export function linkHash(hash: string): {params: URLSearchParams; hash: () => string} {
  const queryAt = hash.indexOf('?')
  const route = hash.startsWith('/') ? hash.slice(0, queryAt === -1 ? hash.length : queryAt) : ''
  const params = new URLSearchParams(route === '' ? hash : hash.slice(route.length + 1))
  return {params, hash: () => [route, params.toString()].filter(Boolean).join('?')}
}

export function magicLinkUrl(pageUrl: string, code: string): string {
  const url = new URL(pageUrl)
  const fragment = linkHash(url.hash.replace(/^#/, ''))
  fragment.params.set(MAGIC_LINK_PARAM, code)
  url.hash = fragment.hash()
  return url.href
}
