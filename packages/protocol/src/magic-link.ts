export const MAGIC_LINK_PARAM = 'conciv_otp'

function readSeparator(fragment: string): string {
  if (fragment === '') return ''
  if (fragment.includes('?')) return '&'
  return fragment.includes('=') && !fragment.startsWith('/') ? '&' : '?'
}

export function magicLinkUrl(pageUrl: string, code: string): string {
  const url = new URL(pageUrl)
  const fragment = url.hash.replace(/^#/, '')
  url.hash = `${fragment}${readSeparator(fragment)}${MAGIC_LINK_PARAM}=${code}`
  return url.href
}
