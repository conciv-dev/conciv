import {MAGIC_LINK_PARAM} from '@conciv/protocol/magic-link'

function stateForNextRouterSync(state: unknown): unknown {
  if (typeof state !== 'object' || state === null || !('__NA' in state)) return state
  const {__NA: _routerMark, ...rest} = state
  return rest
}

function partKey(part: string): string {
  return part.split('=')[0] ?? ''
}

function fragmentParts(hash: string): [route: string, parts: readonly string[]] {
  const fragment = hash.replace(/^#/, '')
  const queryAt = fragment.indexOf('?')
  const route = queryAt === -1 ? '' : fragment.slice(0, queryAt + 1)
  return [route, fragment.slice(route.length).split('&')]
}

function readMagicLinkCode(): string | undefined {
  try {
    const found = fragmentParts(new URL(location.href).hash)[1].find((part) => partKey(part) === MAGIC_LINK_PARAM)
    return found?.slice(MAGIC_LINK_PARAM.length + 1) || undefined
  } catch {
    return undefined
  }
}

function stripMagicLinkCode(): void {
  try {
    const url = new URL(location.href)
    const [route, parts] = fragmentParts(url.hash)
    const query = parts.filter((part) => partKey(part) !== MAGIC_LINK_PARAM).join('&')
    url.hash = query === '' ? route.slice(0, -1) : `${route}${query}`
    history.replaceState(stateForNextRouterSync(history.state), '', url.href)
  } catch {}
}

export function consumeMagicLinkCode(): string | undefined {
  const code = readMagicLinkCode()
  if (code !== undefined) stripMagicLinkCode()
  return code
}
