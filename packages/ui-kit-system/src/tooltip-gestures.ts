import {createEventListener, createEventListenerMap} from '@solid-primitives/event-listener'
import {debounce, type Scheduled} from '@solid-primitives/scheduled'
import {isDocument, isShadowRoot} from './realm.js'
import {decodeTrigger, show, type TooltipMachine, type TooltipMember} from './tooltip-machine.js'

type Press = {value: string; x: number; y: number; pointerId: number}

type Hold = {phase: 'idle'} | {phase: 'holding'; press: Press} | {phase: 'held'}

type Gestures = {machine: TooltipMachine; hold: Hold; holdTimer: Scheduled<[Gestures]>}

type TriggerHit = {value: string; member: TooltipMember}

const LONG_PRESS = 500
const HOLD_SLOP = 10

export function listenToTriggerGestures(machine: TooltipMachine): void {
  const gestures: Gestures = {machine, hold: {phase: 'idle'}, holdTimer: debounce(fireHold, LONG_PRESS)}
  const roots = () => {
    const root = machine.environment().getRootNode()
    return isDocument(root) || isShadowRoot(root) ? [root] : []
  }
  createEventListenerMap(
    roots,
    {
      pointerdown: (event: PointerEvent) => pressTrigger(gestures, event),
      pointermove: (event: PointerEvent) => {
        cancelHoldPastSlop(gestures, event)
        blockHover(gestures, event)
      },
      pointerover: (event: PointerEvent) => blockHover(gestures, event),
      pointerup: () => cancelHold(gestures),
      pointercancel: () => cancelHold(gestures),
      contextmenu: (event: MouseEvent) => keepHoldMenu(gestures, event),
      touchend: (event: TouchEvent) => endHeldTouch(gestures, event),
    },
    {capture: true},
  )
  createEventListener(
    () => machine.environment().getDocument(),
    'visibilitychange',
    () => closeOnHiddenPage(machine),
  )
}

function pressTrigger(gestures: Gestures, event: PointerEvent): void {
  const api = gestures.machine.api()
  const pressed = findTriggerAt(gestures.machine, event)
  if (api.open && pressed?.value !== api.triggerValue) api.setOpen(false)
  gestures.holdTimer.clear()
  gestures.hold = {phase: 'idle'}
  if (pressed === undefined || pressed.member.props.disabled) return
  if (!api.open && closesOnPress(pressed.member)) api.setOpen(false)
  if (event.pointerType === 'mouse') return
  gestures.hold = {
    phase: 'holding',
    press: {value: pressed.value, x: event.clientX, y: event.clientY, pointerId: event.pointerId},
  }
  gestures.holdTimer(gestures)
}

function cancelHoldPastSlop(gestures: Gestures, event: PointerEvent): void {
  const {hold} = gestures
  if (hold.phase === 'holding' && hold.press.pointerId === event.pointerId && isPastSlop(hold.press, event)) {
    cancelHold(gestures)
  }
}

function blockHover(gestures: Gestures, event: PointerEvent): void {
  const hit = findTriggerAt(gestures.machine, event)
  if (hit === undefined) return
  const isPressing = event.buttons !== 0 && closesOnPress(hit.member)
  if (hit.member.props.disabled || isPressing) event.preventDefault()
}

function cancelHold(gestures: Gestures): void {
  if (gestures.hold.phase !== 'holding') return
  gestures.holdTimer.clear()
  gestures.hold = {phase: 'idle'}
}

function keepHoldMenu(gestures: Gestures, event: MouseEvent): void {
  if (gestures.hold.phase === 'holding') event.preventDefault()
}

function endHeldTouch(gestures: Gestures, event: TouchEvent): void {
  if (gestures.hold.phase !== 'held') return
  event.preventDefault()
  gestures.hold = {phase: 'idle'}
}

function fireHold(gestures: Gestures): void {
  if (gestures.hold.phase !== 'holding') return
  const {value} = gestures.hold.press
  gestures.hold = {phase: 'held'}
  show(gestures.machine, value)
}

function closeOnHiddenPage(machine: TooltipMachine): void {
  if (machine.environment().getDocument().visibilityState === 'hidden') machine.api().setOpen(false)
}

function findTriggerAt(machine: TooltipMachine, event: Event): TriggerHit | undefined {
  const target = event.target
  if (!(target instanceof machine.environment().getWindow().Element)) return undefined
  const value = target.closest(`[data-ownedby~="${CSS.escape(machine.id)}"]`)?.getAttribute('data-tooltip-value')
  if (!value) return undefined
  const member = machine.members.get(decodeTrigger(value).key)
  return member === undefined ? undefined : {value, member}
}

function isPastSlop(press: Press, event: PointerEvent): boolean {
  return Math.hypot(event.clientX - press.x, event.clientY - press.y) > HOLD_SLOP
}

function closesOnPress(member: TooltipMember): boolean {
  return member.props.closeOnPointerDown ?? member.props.closeOnClick ?? true
}
