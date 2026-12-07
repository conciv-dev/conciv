export const MAGIC_LINK_PARAM = 'conciv_otp'

export function magicLinkUrl(pageUrl: string, code: string): string {
  const url = new URL(pageUrl)
  const fragment = new URLSearchParams(url.hash.replace(/^#/, ''))
  fragment.set(MAGIC_LINK_PARAM, code)
  url.hash = fragment.toString()
  return url.href
}
