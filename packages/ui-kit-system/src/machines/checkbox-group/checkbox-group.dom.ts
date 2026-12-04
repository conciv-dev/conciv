import type {Scope} from '@zag-js/core'

const getRootId = (scope: Scope) => scope.ids?.root ?? `checkbox-group:${scope.id}`
const getRootEl = (scope: Scope) => scope.getById(getRootId(scope))

const getCheckboxEl = (scope: Scope, value: string) =>
  getRootEl(scope)?.querySelector<HTMLInputElement>(`input[type="checkbox"][value="${CSS.escape(value)}"]`) ?? undefined

const isCheckboxDisabled = (scope: Scope, value: string) => !!getCheckboxEl(scope, value)?.disabled

export {getCheckboxEl, getRootEl, getRootId, isCheckboxDisabled}
