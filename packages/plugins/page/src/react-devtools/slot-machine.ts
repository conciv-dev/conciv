export type SlotCounts = {
  readonly renderers: number
  readonly readable: number
  readonly interfaces: number
}

export type HookSlot =
  | {readonly kind: 'absent'}
  | ({readonly kind: 'refresh-stub'} & SlotCounts)
  | ({readonly kind: 'instrumented'; readonly source: string} & SlotCounts)
  | ({readonly kind: 'devtools'; readonly agent: boolean} & SlotCounts)
  | ({readonly kind: 'unrecognised'} & SlotCounts)

export type HookPlan =
  | {readonly action: 'install'}
  | {readonly action: 'upgrade'}
  | {readonly action: 'join'}
  | {readonly action: 'decline'; readonly because: string}

export const BACKEND_UNAVAILABLE =
  'The React DevTools backend could not be installed on this page. A content security policy that forbids an inline script stops it.'

const ANOTHER_PANEL_DRIVES_IT =
  'Another React DevTools panel is open on this page and is driving its hook. Close it to use this one: conciv does not attach a second agent while that one runs.'

export function planFor(slot: HookSlot): HookPlan {
  if (slot.kind === 'absent') return {action: 'install'}
  if (slot.kind === 'devtools')
    return slot.agent ? {action: 'decline', because: ANOTHER_PANEL_DRIVES_IT} : {action: 'join'}
  return {action: 'upgrade'}
}

export function describeSlot(slot: HookSlot): string {
  switch (slot.kind) {
    case 'absent':
      return 'none on the page'
    case 'refresh-stub':
      return "react-refresh's stub"
    case 'instrumented':
      return `bippy's patched hook (${slot.source})`
    case 'devtools':
      return slot.agent
        ? 'a full React DevTools hook with its agent already running'
        : 'a full React DevTools hook we did not install, with no agent on it'
    case 'unrecognised':
      return 'an object we do not recognise'
  }
}

export function describePlan(plan: HookPlan): string {
  switch (plan.action) {
    case 'install':
      return 'installed the devtools backend'
    case 'upgrade':
      return 'upgraded the hook that was there'
    case 'join':
      return 'joined the hook that was there'
    case 'decline':
      return 'declined'
  }
}
