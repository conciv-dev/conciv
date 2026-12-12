import {createEventListenerMap} from '@solid-primitives/event-listener'
import {debounce, type Scheduled} from '@solid-primitives/scheduled'
import {isDocumentOrShadowRoot} from './realm.js'
import type {TooltipApi, TooltipMachine, TooltipMember, TooltipTrigger} from './tooltip-machine.js'

export type GestureTrigger = {member: TooltipMember; value: string | undefined}

export type TriggerGestures = {handlersFor: (trigger: GestureTrigger) => TriggerHandlers}

type TriggerHandlers = Pick<
  ReturnType<TooltipApi['getTriggerProps']>,
  'onPointerDown' | 'onPointerMove' | 'onPointerOver' | 'onContextMenu' | 'onTouchEnd'
>

type TriggerPress = {trigger: GestureTrigger; event: PointerEvent & {currentTarget: Element}}

type Press = {trigger: TooltipTrigger; element: Element; x: number; y: number; pointerId: number}

type Hold =
  | {phase: 'idle'}
  | {phase: 'holding'; press: Press}
  | {phase: 'held'; press: Press}
  | {phase: 'released'; press: Press}

type HoldStep = {type: 'press'; press: Press} | {type: 'fire' | 'lift' | 'cancel' | 'end'}

type Gestures = {machine: TooltipMachine; hold: Hold; holdTimer: Scheduled<[]>}

const LONG_PRESS = 500
const HOLD_SLOP = 10
const IDLE: Hold = {phase: 'idle'}

export function createTriggerGestures(machine: TooltipMachine): TriggerGestures {
  const gestures: Gestures = {machine, hold: IDLE, holdTimer: debounce(() => fireHold(gestures), LONG_PRESS)}
  createEventListenerMap(
    () => environmentRoots(machine),
    {
      pointerdown: (event: PointerEvent) => pressAnywhere(gestures, event),
      pointermove: (event: PointerEvent) => cancelHoldPastSlop(gestures, event),
      pointerup: () => moveHold(gestures, {type: 'cancel'}),
      pointercancel: () => moveHold(gestures, {type: 'cancel'}),
    },
    {capture: true},
  )
  return {handlersFor: (trigger) => triggerHandlers(gestures, trigger)}
}

function fireHold(gestures: Gestures): void {
  if (gestures.hold.phase !== 'holding') return
  const {trigger} = gestures.hold.press
  moveHold(gestures, {type: 'fire'})
  gestures.machine.showTrigger(trigger)
}

function environmentRoots(machine: TooltipMachine): (Document | ShadowRoot)[] {
  const root = machine.environment().getRootNode()
  return isDocumentOrShadowRoot(root) ? [root] : []
}

function moveHold(gestures: Gestures, step: HoldStep): void {
  gestures.hold = nextHold(gestures.hold, step)
  if (step.type === 'press') gestures.holdTimer()
  else if (gestures.hold.phase !== 'holding') gestures.holdTimer.clear()
}

function nextHold(hold: Hold, step: HoldStep): Hold {
  if (step.type === 'press') return {phase: 'holding', press: step.press}
  if (step.type === 'end') return IDLE
  if (hold.phase === 'holding' && step.type === 'fire') return {phase: 'held', press: hold.press}
  if (hold.phase === 'holding' && step.type === 'cancel') return IDLE
  if (hold.phase === 'held' && step.type === 'lift') return {phase: 'released', press: hold.press}
  return hold
}

function pressAnywhere(gestures: Gestures, event: PointerEvent): void {
  closeWhenPressedAwayFromHold(gestures, event)
  moveHold(gestures, {type: 'end'})
}

function closeWhenPressedAwayFromHold(gestures: Gestures, event: PointerEvent): void {
  const {hold} = gestures
  const isShownByHold = hold.phase === 'held' || hold.phase === 'released'
  if (isShownByHold && !event.composedPath().includes(hold.press.element)) gestures.machine.api().setOpen(false)
}

function cancelHoldPastSlop(gestures: Gestures, event: PointerEvent): void {
  const {hold} = gestures
  if (hold.phase === 'holding' && hold.press.pointerId === event.pointerId && isPastSlop(hold.press, event)) {
    moveHold(gestures, {type: 'cancel'})
  }
}

function isPastSlop(press: Press, event: PointerEvent): boolean {
  return Math.hypot(event.clientX - press.x, event.clientY - press.y) > HOLD_SLOP
}

function triggerHandlers(gestures: Gestures, trigger: GestureTrigger): TriggerHandlers {
  return {
    onPointerDown: (event) => pressTrigger(gestures, {trigger, event}),
    onPointerMove: (event) => keepClosedWhilePressed(trigger.member, event),
    onPointerOver: (event) => keepClosedWhilePressed(trigger.member, event),
    onContextMenu: (event) => suppressHoldMenu(gestures, event),
    onTouchEnd: (event) => endHeldTouch(gestures, event),
  }
}

function pressTrigger(gestures: Gestures, press: TriggerPress): void {
  if (isClosedByPress(press.trigger.member)) cancelPendingOpen(gestures.machine.api())
  startHold(gestures, press)
}

function isClosedByPress(member: TooltipMember): boolean {
  return member.props.closeOnPointerDown ?? member.props.closeOnClick ?? true
}

function cancelPendingOpen(api: TooltipApi): void {
  if (!api.open) api.setOpen(false)
}

function startHold(gestures: Gestures, {trigger, event}: TriggerPress): void {
  if (event.pointerType === 'mouse') return
  const press = {
    trigger: {key: trigger.member.key, value: trigger.value},
    element: event.currentTarget,
    x: event.clientX,
    y: event.clientY,
    pointerId: event.pointerId,
  }
  moveHold(gestures, {type: 'press', press})
}

function keepClosedWhilePressed(member: TooltipMember, event: PointerEvent): void {
  if (event.buttons !== 0 && isClosedByPress(member)) event.preventDefault()
}

function suppressHoldMenu(gestures: Gestures, event: MouseEvent): void {
  if (gestures.hold.phase === 'holding') event.preventDefault()
}

function endHeldTouch(gestures: Gestures, event: TouchEvent): void {
  if (gestures.hold.phase !== 'held') return
  event.preventDefault()
  moveHold(gestures, {type: 'lift'})
}
