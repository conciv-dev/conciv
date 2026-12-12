import {takeMagicLinkCode, type LinkCode} from '@conciv/protocol/magic-link'

const LINK_NAVIGATION_EVENTS = ['popstate', 'hashchange']

function stateForNextRouterSync(state: unknown): unknown {
  if (typeof state !== 'object' || state === null || !('__NA' in state)) return state
  const {__NA: _routerMark, ...rest} = state
  return rest
}

function readMagicLink(): ReturnType<typeof takeMagicLinkCode> {
  try {
    return takeMagicLinkCode(location.href)
  } catch {
    return undefined
  }
}

export function consumeMagicLinkCode(): LinkCode | undefined {
  const taken = readMagicLink()
  if (taken === undefined) return undefined
  try {
    history.replaceState(stateForNextRouterSync(history.state), '', taken.href)
  } catch {}
  return {code: taken.code, opener: taken.opener}
}

export function watchMagicLinkCodes(signIn: (link: LinkCode) => void): void {
  const consume = (): void => {
    const link = consumeMagicLinkCode()
    if (link !== undefined) signIn(link)
  }
  LINK_NAVIGATION_EVENTS.forEach((type) => window.addEventListener(type, consume))
}
