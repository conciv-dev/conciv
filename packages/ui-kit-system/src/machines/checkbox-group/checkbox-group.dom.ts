import type {Scope} from '@zag-js/core'

const getRootId = (scope: Scope) => scope.ids?.root ?? `checkbox-group:${scope.id}`
const getRootEl = (scope: Scope) => scope.getById<HTMLElement>(getRootId(scope))

function getCheckboxEls(scope: Scope) {
  return [...(getRootEl(scope)?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]') ?? [])]
}

export {getCheckboxEls, getRootEl, getRootId}
