const MAGIC_LINK_PARAM = 'conciv_otp'

function stateNextRouterSeesAsOutsideChange(state: unknown): unknown {
  if (typeof state !== 'object' || state === null || !('__NA' in state)) return state
  const {__NA: _routerMark, ...rest} = state
  return rest
}

export function consumeMagicLinkCode(): string | undefined {
  if (typeof location === 'undefined') return undefined
  const url = new URL(location.href)
  const fragment = new URLSearchParams(url.hash.replace(/^#/, ''))
  const code = fragment.get(MAGIC_LINK_PARAM)
  if (code === null) return undefined
  fragment.delete(MAGIC_LINK_PARAM)
  url.hash = fragment.toString()
  history.replaceState(stateNextRouterSeesAsOutsideChange(history.state), '', url.href)
  return code
}
