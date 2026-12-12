import {Tool, type Rule} from '@conciv/backend-plugin-api'
import {id as skillId} from './skill.js'

export const ACCESS = [
  {action: 'page', resource: '*'},
  {action: 'skill', resource: skillId},
] as const

export function reconcilePagePermissions(current: readonly Rule[] | undefined, allow: boolean): Rule[] | undefined {
  const rules = current ?? []
  const kept = rules.filter(
    (rule) =>
      rule.effect !== 'allow' ||
      !ACCESS.some((access) => access.action === rule.action && access.resource === rule.resource),
  )
  const next = allow ? [...kept, ...ACCESS.map((rule) => ({...rule, effect: 'allow' as const}))] : kept
  const unchanged =
    next.length === rules.length &&
    next.every(
      (rule, index) =>
        rule.action === rules[index]?.action &&
        rule.resource === rules[index]?.resource &&
        rule.effect === rules[index]?.effect,
    )

  return unchanged ? undefined : next
}

export const FIND_PAGE_TAB =
  'find its tab with browser_tabs.list (outside the conciv widget: list_tabs, or conciv tools tabs)'

export function disconnectedBeforeDispatch() {
  return Tool.toolError({
    message: `[page.disconnected] The page disconnected before this action was sent; no action ran. Once the page is open again, ${FIND_PAGE_TAB}.`,
  })
}
