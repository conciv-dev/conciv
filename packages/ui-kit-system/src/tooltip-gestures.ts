import type {UseEnvironmentContext} from '@ark-ui/solid/environment'
import {createEventListenerMap} from '@solid-primitives/event-listener'
import {createDebouncer, type SolidDebouncer} from '@tanstack/solid-pacer'
import type {Accessor} from 'solid-js'
import {isDocumentOrShadowRoot} from './realm.js'
import type {TooltipMachine, ZagTriggerProps} from './tooltip-machine.js'

export type TriggerGestures = {handlersFor: (key: string) => TriggerHandlers}

type TriggerHandlers = Pick<
  ZagTriggerProps,
  'onPointerDown' | 'onPointerMove' | 'onPointerOver' | 'onContextMenu' | 'onTouchEnd'
>

type TriggerPointer = {key: string; event: PointerEvent & {currentTarget: Element}}

type Press = {key: string; element: Element; x: number; y: number; pointerId: number}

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
      pointerup: (event: PointerEvent) => cancelOwnHold(gestures, event),
      pointercancel: (event: PointerEvent) => cancelOwnHold(gestures, event),
    },
    {capture: true},
  )
  return {handlersFor: (key) => triggerHandlers(gestures, key)}
}

function fireHold(gestures: Gestures): void {
  if (gestures.hold.phase !== 'holding') return
  const {press} = gestures.hold
  if (isStale(gestures, press)) {
    stepHold(gestures, {type: 'cancel'})
    return
  }
  stepHold(gestures, {type: 'fire'})
  gestures.machine.show.trigger(press.key)
}

function isStale(gestures: Gestures, press: Press): boolean {
  const member = gestures.machine.members.find(press.key)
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

function cancelOwnHold(gestures: Gestures, event: PointerEvent): void {
  if (isHoldingPointer(gestures.hold, event)) stepHold(gestures, {type: 'cancel'})
}

function cancelHoldPastSlop(gestures: Gestures, event: PointerEvent): void {
  const {hold} = gestures
  if (isHoldingPointer(hold, event) && isPastSlop(hold.press, event)) stepHold(gestures, {type: 'cancel'})
}

function isHoldingPointer(hold: Hold, event: PointerEvent): hold is Extract<Hold, {phase: 'holding'}> {
  return hold.phase === 'holding' && hold.press.pointerId === event.pointerId
}

function isPastSlop(press: Press, event: PointerEvent): boolean {
  return Math.hypot(event.clientX - press.x, event.clientY - press.y) > HOLD_SLOP
}

function triggerHandlers(gestures: Gestures, key: string): TriggerHandlers {
  return {
    onPointerDown: (event) => pressTrigger(gestures, {key, event}),
    onPointerMove: (event) => preventZagOpenWhilePressed(gestures, {key, event}),
    onPointerOver: (event) => preventZagOpenWhilePressed(gestures, {key, event}),
    onContextMenu: (event) => suppressHoldMenu(gestures, event),
    onTouchEnd: (event) => endHeldTouch(gestures, event),
  }
}

function pressTrigger(gestures: Gestures, pointer: TriggerPointer): void {
  if (isClosedByPress(gestures, pointer.key)) gestures.machine.show.cancel()
  startHold(gestures, pointer)
}

function isClosedByPress(gestures: Gestures, key: string): boolean {
  const props = gestures.machine.members.find(key)?.props
  return props?.closeOnPointerDown ?? props?.closeOnClick ?? true
}

function startHold(gestures: Gestures, {key, event}: TriggerPointer): void {
  if (event.pointerType === 'mouse') return
  const press = {key, element: event.currentTarget, x: event.clientX, y: event.clientY, pointerId: event.pointerId}
  stepHold(gestures, {type: 'press', press})
}

function preventZagOpenWhilePressed(gestures: Gestures, pointer: TriggerPointer): void {
  if (pointer.event.buttons !== 0 && isClosedByPress(gestures, pointer.key)) pointer.event.preventDefault()
}

function suppressHoldMenu(gestures: Gestures, event: MouseEvent): void {
  if (gestures.hold.phase === 'holding' || gestures.hold.phase === 'held') event.preventDefault()
}

function endHeldTouch(gestures: Gestures, event: TouchEvent): void {
  if (gestures.hold.phase !== 'held') return
  event.preventDefault()
  stepHold(gestures, {type: 'lift'})
}
