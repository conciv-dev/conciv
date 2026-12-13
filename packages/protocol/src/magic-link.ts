export const MAGIC_LINK_PARAM = 'conciv_otp'

export function linkHash(hash: string): {code: string | null; hash: (code: string | null) => string} {
  const queryAt = hash.indexOf('?')
  const route = hash.startsWith('/') ? hash.slice(0, queryAt === -1 ? hash.length : queryAt) : ''
  const query = route === '' ? hash : hash.slice(route.length + 1)
  const kept = (query === '' ? [] : query.split('&')).filter(
    (part) => [...new URLSearchParams(part).keys()][0] !== MAGIC_LINK_PARAM,
  )
  return {
    code: new URLSearchParams(query).get(MAGIC_LINK_PARAM),
    hash: (code) =>
      [route, [...kept, ...(code === null ? [] : [`${MAGIC_LINK_PARAM}=${code}`])].join('&')].filter(Boolean).join('?'),
  }
}

export function magicLinkUrl(pageUrl: string, code: string): string {
  const url = new URL(pageUrl)
  url.hash = linkHash(url.hash.replace(/^#/, '')).hash(code)
  return url.href
}
