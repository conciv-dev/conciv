import type {Scope} from '@zag-js/core'

const getInputId = (scope: Scope) => scope.ids?.input ?? `p-input-${scope.id}-input`
const getInputEl = (scope: Scope) => scope.getById<HTMLInputElement>(getInputId(scope))

export {getInputEl, getInputId}
