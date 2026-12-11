import {createEventListenerMap} from '@solid-primitives/event-listener'
import {debounce, type Scheduled} from '@solid-primitives/scheduled'
import type {JSX} from 'solid-js'
import {isDocumentOrShadowRoot} from './realm.js'
import type {TooltipApi, TooltipMachine, TooltipMember} from './tooltip-machine.js'

export type GestureTrigger = {value: string; member: TooltipMember}

export type TriggerGestures = {handlersFor: (trigger: GestureTrigger) => TriggerHandlers}

type TriggerHandlers = {
  onPointerDown: JSX.EventHandler<Element, PointerEvent>
  onPointerMove: JSX.EventHandler<Element, PointerEvent>
  onPointerOver: JSX.EventHandler<Element, PointerEvent>
  onContextMenu: JSX.EventHandler<Element, MouseEvent>
  onTouchEnd: JSX.EventHandler<Element, TouchEvent>
}

type TriggerPress = {trigger: GestureTrigger; event: PointerEvent & {currentTarget: Element}}

type Press = {value: string; element: Element; x: number; y: number; pointerId: number}

type Hold =
  | {phase: 'idle'}
  | {phase: 'holding'; press: Press}
  | {phase: 'held'; element: Element}
  | {phase: 'released'; element: Element}

type Gestures = {machine: TooltipMachine; hold: Hold; holdTimer: Scheduled<[Gestures]>}

const LONG_PRESS = 500
const HOLD_SLOP = 10

export function createTriggerGestures(machine: TooltipMachine): TriggerGestures {
  const gestures: Gestures = {machine, hold: {phase: 'idle'}, holdTimer: debounce(fireHold, LONG_PRESS)}
  createEventListenerMap(
    () => environmentRoots(machine),
    {
      pointerdown: (event: PointerEvent) => endHoldOnPress(gestures, event),
      pointermove: (event: PointerEvent) => cancelHoldPastSlop(gestures, event),
      pointerup: () => cancelHold(gestures),
      pointercancel: () => cancelHold(gestures),
    },
    {capture: true},
  )
  return {handlersFor: (trigger) => triggerHandlers(gestures, trigger)}
}

function environmentRoots(machine: TooltipMachine): (Document | ShadowRoot)[] {
  const root = machine.environment().getRootNode()
  return isDocumentOrShadowRoot(root) ? [root] : []
}

function endHoldOnPress(gestures: Gestures, event: PointerEvent): void {
  const {hold} = gestures
  gestures.holdTimer.clear()
  gestures.hold = {phase: 'idle'}
  if (isPressAwayFromHold(hold, event)) gestures.machine.api().setOpen(false)
}

function isPressAwayFromHold(hold: Hold, event: PointerEvent): boolean {
  const isShownByHold = hold.phase === 'held' || hold.phase === 'released'
  return isShownByHold && !event.composedPath().includes(hold.element)
}

function cancelHoldPastSlop(gestures: Gestures, event: PointerEvent): void {
  const {hold} = gestures
  if (hold.phase === 'holding' && hold.press.pointerId === event.pointerId && isPastSlop(hold.press, event)) {
    cancelHold(gestures)
  }
}

function isPastSlop(press: Press, event: PointerEvent): boolean {
  return Math.hypot(event.clientX - press.x, event.clientY - press.y) > HOLD_SLOP
}

function cancelHold(gestures: Gestures): void {
  if (gestures.hold.phase !== 'holding') return
  gestures.holdTimer.clear()
  gestures.hold = {phase: 'idle'}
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
  gestures.hold = {
    phase: 'holding',
    press: {
      value: trigger.value,
      element: event.currentTarget,
      x: event.clientX,
      y: event.clientY,
      pointerId: event.pointerId,
    },
  }
  gestures.holdTimer(gestures)
}

function fireHold(gestures: Gestures): void {
  if (gestures.hold.phase !== 'holding') return
  const {value, element} = gestures.hold.press
  gestures.hold = {phase: 'held', element}
  gestures.machine.show(value)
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
  gestures.hold = {phase: 'released', element: gestures.hold.element}
}
