import type {Scope} from '@zag-js/core'

const FOLDED_HEIGHT = 30

export const getRootId = (scope: Scope) => scope.ids?.root ?? `title-bar:${scope.id}:root`
export const getBarId = (scope: Scope) => scope.ids?.bar ?? `title-bar:${scope.id}:bar`
export const getRootEl = (scope: Scope) => scope.getById<HTMLElement>(getRootId(scope))
const getBarEl = (scope: Scope) => scope.getById<HTMLElement>(getBarId(scope))

export function readReach(scope: Scope): number {
  return Math.max(0, (getBarEl(scope)?.offsetHeight ?? 0) - FOLDED_HEIGHT)
}

function isFoldMotion(scope: Scope, animation: Animation) {
  return animation instanceof scope.getWin().CSSTransition && animation.transitionProperty === '--fold'
}

export function cancelFoldMotion(scope: Scope) {
  const animations = getRootEl(scope)?.getAnimations() ?? []
  animations.filter((animation) => isFoldMotion(scope, animation)).forEach((animation) => animation.cancel())
}
