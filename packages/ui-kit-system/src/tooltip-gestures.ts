import type {UseEnvironmentContext} from '@ark-ui/solid/environment'
import {createEventListenerMap} from '@solid-primitives/event-listener'
import {createDebouncer, type SolidDebouncer} from '@tanstack/solid-pacer'
import type {Accessor} from 'solid-js'
import {isDocumentOrShadowRoot} from './realm.js'
import type {TooltipMachine, TooltipTrigger, ZagTriggerProps} from './tooltip-machine.js'

export type TriggerGestures = {handlersFor: (trigger: TooltipTrigger) => TriggerHandlers}

type TriggerHandlers = Pick<
  ZagTriggerProps,
  'onPointerDown' | 'onPointerMove' | 'onPointerOver' | 'onContextMenu' | 'onTouchEnd'
>

type TriggerPointer = {trigger: TooltipTrigger; event: PointerEvent & {currentTarget: Element}}

type Press = {trigger: TooltipTrigger; element: Element; x: number; y: number; pointerId: number}

type Hold =
  | {phase: 'idle'}
  | {phase: 'holding'; press: Press}
  | {phase: 'held'; press: Press}
  | {phase: 'released'; press: Press}

type HoldStep = {type: 'press'; press: Press} | {type: 'fire' | 'lift' | 'cancel' | 'end'}

type Gestures = {machine: TooltipMachine; hold: Hold; holdTimer: SolidDebouncer<() => void>}

const LONG_PRESS = 500
const HOLD_SLOP = 10
const IDLE: Hold = {phase: 'idle'}

export function createTriggerGestures(
  machine: TooltipMachine,
  environment: Accessor<UseEnvironmentContext>,
): TriggerGestures {
  const gestures: Gestures = {
    machine,
    hold: IDLE,
    holdTimer: createDebouncer(() => fireHold(gestures), {wait: LONG_PRESS}),
  }
  createEventListenerMap(
    () => environmentRoots(environment()),
    {
      pointerdown: (event: PointerEvent) => pressAnywhere(gestures, event),
      pointermove: (event: PointerEvent) => cancelHoldPastSlop(gestures, event),
      pointerup: () => stepHold(gestures, {type: 'cancel'}),
      pointercancel: () => stepHold(gestures, {type: 'cancel'}),
    },
    {capture: true},
  )
  return {handlersFor: (trigger) => triggerHandlers(gestures, trigger)}
}

function fireHold(gestures: Gestures): void {
  if (gestures.hold.phase !== 'holding') return
  const {press} = gestures.hold
  if (isStale(gestures, press)) {
    stepHold(gestures, {type: 'cancel'})
    return
  }
  stepHold(gestures, {type: 'fire'})
  gestures.machine.show.trigger(press.trigger)
}

function isStale(gestures: Gestures, press: Press): boolean {
  const member = gestures.machine.members.find(press.trigger.key)
  return member === undefined || member.props.disabled === true || !press.element.isConnected
}

function environmentRoots(environment: UseEnvironmentContext): (Document | ShadowRoot)[] {
  const root = environment.getRootNode()
  return isDocumentOrShadowRoot(root) ? [root] : []
}

function stepHold(gestures: Gestures, step: HoldStep): void {
  gestures.hold = nextHold(gestures.hold, step)
  if (step.type === 'press') gestures.holdTimer.maybeExecute()
  else if (gestures.hold.phase !== 'holding') gestures.holdTimer.cancel()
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
  stepHold(gestures, {type: 'end'})
}

function closeWhenPressedAwayFromHold(gestures: Gestures, event: PointerEvent): void {
  const {hold} = gestures
  const isShownByHold = hold.phase === 'held' || hold.phase === 'released'
  if (isShownByHold && !event.composedPath().includes(hold.press.element)) gestures.machine.api().setOpen(false)
}

function cancelHoldPastSlop(gestures: Gestures, event: PointerEvent): void {
  const {hold} = gestures
  if (hold.phase === 'holding' && hold.press.pointerId === event.pointerId && isPastSlop(hold.press, event)) {
    stepHold(gestures, {type: 'cancel'})
  }
}

function isPastSlop(press: Press, event: PointerEvent): boolean {
  return Math.hypot(event.clientX - press.x, event.clientY - press.y) > HOLD_SLOP
}

function triggerHandlers(gestures: Gestures, trigger: TooltipTrigger): TriggerHandlers {
  return {
    onPointerDown: (event) => pressTrigger(gestures, {trigger, event}),
    onPointerMove: (event) => preventZagOpenWhilePressed(gestures, {trigger, event}),
    onPointerOver: (event) => preventZagOpenWhilePressed(gestures, {trigger, event}),
    onContextMenu: (event) => suppressHoldMenu(gestures, event),
    onTouchEnd: (event) => endHeldTouch(gestures, event),
  }
}

function pressTrigger(gestures: Gestures, pointer: TriggerPointer): void {
  if (isClosedByPress(gestures, pointer.trigger)) gestures.machine.show.cancel()
  startHold(gestures, pointer)
}

function isClosedByPress(gestures: Gestures, trigger: TooltipTrigger): boolean {
  const props = gestures.machine.members.find(trigger.key)?.props
  return props?.closeOnPointerDown ?? props?.closeOnClick ?? true
}

function startHold(gestures: Gestures, {trigger, event}: TriggerPointer): void {
  if (event.pointerType === 'mouse') return
  const press = {trigger, element: event.currentTarget, x: event.clientX, y: event.clientY, pointerId: event.pointerId}
  stepHold(gestures, {type: 'press', press})
}

function preventZagOpenWhilePressed(gestures: Gestures, pointer: TriggerPointer): void {
  if (pointer.event.buttons !== 0 && isClosedByPress(gestures, pointer.trigger)) pointer.event.preventDefault()
}

function suppressHoldMenu(gestures: Gestures, event: MouseEvent): void {
  if (gestures.hold.phase === 'holding' || gestures.hold.phase === 'held') event.preventDefault()
}

function endHeldTouch(gestures: Gestures, event: TouchEvent): void {
  if (gestures.hold.phase !== 'held') return
  event.preventDefault()
  stepHold(gestures, {type: 'lift'})
}
