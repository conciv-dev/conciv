const MAGIC_LINK_PARAM = 'conciv_otp'

function stateNextRouterSeesAsOutsideChange(state: unknown): unknown {
  if (typeof state !== 'object' || state === null || !('__NA' in state)) return state
  const {__NA: _routerMark, ...rest} = state
  return rest
}

function linkFragment(url: URL): URLSearchParams {
  return new URLSearchParams(url.hash.replace(/^#/, ''))
}

function readMagicLinkCode(): string | undefined {
  try {
    return linkFragment(new URL(location.href)).get(MAGIC_LINK_PARAM) || undefined
  } catch {
    return undefined
  }
}

function stripMagicLinkCode(): void {
  try {
    const url = new URL(location.href)
    const fragment = linkFragment(url)
    fragment.delete(MAGIC_LINK_PARAM)
    url.hash = fragment.toString()
    history.replaceState(stateNextRouterSeesAsOutsideChange(history.state), '', url.href)
  } catch {}
}

export function consumeMagicLinkCode(): string | undefined {
  const code = readMagicLinkCode()
  if (code !== undefined) stripMagicLinkCode()
  return code
}
