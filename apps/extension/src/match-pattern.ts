const PATTERN = /^(\*|https?):\/\/(\*\.[^/*]+|[^/*]+)(\/.*)$/
const REGEX_SPECIALS = /[.+?^${}()|[\]\\]/g

export type MatchPattern = {scheme: string; host: string; subdomains: boolean; path: string}

export function parseMatchPattern(pattern: string): MatchPattern | undefined {
  const [, scheme, host, path] = PATTERN.exec(pattern) ?? []
  if (scheme === undefined || host === undefined || path === undefined) return undefined
  return host.startsWith('*.')
    ? {scheme, host: host.slice(2), subdomains: true, path}
    : {scheme, host, subdomains: false, path}
}

function pathExpression(path: string): RegExp {
  return new RegExp(
    `^${path
      .split('*')
      .map((part) => part.replace(REGEX_SPECIALS, '\\$&'))
      .join('.*')}$`,
  )
}

function matchesScheme(parsed: MatchPattern, url: URL): boolean {
  const scheme = url.protocol.slice(0, -1)
  return parsed.scheme === '*' ? scheme === 'http' || scheme === 'https' : parsed.scheme === scheme
}

function matchesHost(parsed: MatchPattern, hostname: string): boolean {
  if (!parsed.subdomains) return hostname === parsed.host
  return hostname === parsed.host || hostname.endsWith(`.${parsed.host}`)
}

export function matchesUrl(pattern: string, url: URL): boolean {
  const parsed = parseMatchPattern(pattern)
  if (parsed === undefined || !matchesScheme(parsed, url) || !matchesHost(parsed, url.hostname)) return false
  return pathExpression(parsed.path).test(url.pathname + url.search)
}

export function readHostKey(pattern: string): string | undefined {
  return parseMatchPattern(pattern)?.host
}

export function readHostKeys(hostname: string): string[] {
  const labels = hostname.split('.')
  return labels.map((_label, index) => labels.slice(index).join('.'))
}
