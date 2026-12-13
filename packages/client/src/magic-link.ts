import {MAGIC_LINK_PARAM, linkHash} from '@conciv/protocol/magic-link'

function stateForNextRouterSync(state: unknown): unknown {
  if (typeof state !== 'object' || state === null || !('__NA' in state)) return state
  const {__NA: _routerMark, ...rest} = state
  return rest
}

function readMagicLinkCode(): string | undefined {
  try {
    return linkHash(new URL(location.href).hash.replace(/^#/, '')).params.get(MAGIC_LINK_PARAM) || undefined
  } catch {
    return undefined
  }
}

function stripMagicLinkCode(): void {
  try {
    const url = new URL(location.href)
    const fragment = linkHash(url.hash.replace(/^#/, ''))
    fragment.params.delete(MAGIC_LINK_PARAM)
    url.hash = fragment.hash()
    history.replaceState(stateForNextRouterSync(history.state), '', url.href)
  } catch {}
}

export function consumeMagicLinkCode(): string | undefined {
  const code = readMagicLinkCode()
  if (code !== undefined) stripMagicLinkCode()
  return code
}
