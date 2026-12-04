import type {Scope} from '@zag-js/core'

const getRootId = (scope: Scope) => scope.ids?.root ?? `button:${scope.id}`
const getRootEl = (scope: Scope) => scope.getById<HTMLButtonElement>(getRootId(scope))

export {getRootEl, getRootId}
