import {takeMagicLinkCode} from '@conciv/protocol/magic-link'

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

export function consumeMagicLinkCode(): string | undefined {
  const taken = readMagicLink()
  if (taken === undefined) return undefined
  try {
    history.replaceState(stateForNextRouterSync(history.state), '', taken.href)
  } catch {}
  return taken.code
}

export function watchMagicLinkCodes(signIn: (code: string) => void): void {
  const consume = (): void => {
    const code = consumeMagicLinkCode()
    if (code !== undefined) signIn(code)
  }
  LINK_NAVIGATION_EVENTS.forEach((type) => window.addEventListener(type, consume))
}
