import type {Scope} from '@zag-js/core'
import type {Box} from '../layout.js'

export const THROW_ANIMATION = 'launcher-throw'

export const getRootId = (scope: Scope) => scope.ids?.root ?? `launcher-place:${scope.id}:root`
export const getLauncherId = (scope: Scope) => scope.ids?.launcher ?? `launcher-place:${scope.id}:launcher`
export const getTabId = (scope: Scope) => scope.ids?.tab ?? `launcher-place:${scope.id}:tab`
const getPanelId = (scope: Scope) => scope.ids?.panel ?? 'conciv-chat-panel'
export const getRootEl = (scope: Scope) => scope.getById<HTMLElement>(getRootId(scope))
export const getLauncherEl = (scope: Scope) => scope.getById<HTMLElement>(getLauncherId(scope))
export const getTabEl = (scope: Scope) => scope.getById<HTMLButtonElement>(getTabId(scope))
export const getPanelEl = (scope: Scope) => scope.getById<HTMLElement>(getPanelId(scope))

export function measureBox(element: HTMLElement): Box {
  return {left: element.offsetLeft, top: element.offsetTop, width: element.offsetWidth, height: element.offsetHeight}
}
