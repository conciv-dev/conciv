import type {Scope} from '@zag-js/core'

const getRootId = (scope: Scope) => scope.ids?.root ?? `launcher-place:${scope.id}:root`
const getLauncherId = (scope: Scope) => scope.ids?.launcher ?? `launcher-place:${scope.id}:launcher`
const getTabId = (scope: Scope) => scope.ids?.tab ?? `launcher-place:${scope.id}:tab`
const getPanelId = (scope: Scope) => scope.ids?.panel ?? `launcher-place:${scope.id}:panel`
const getLauncherEl = (scope: Scope) => scope.getById<HTMLElement>(getLauncherId(scope))

export {getLauncherEl, getLauncherId, getPanelId, getRootId, getTabId}
