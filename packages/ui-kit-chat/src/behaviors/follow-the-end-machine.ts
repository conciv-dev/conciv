import {SCROLL_END_THRESHOLD_PX} from './scroll-end.js'

export type ScrollRest =
  | {readonly type: 'following'}
  | {readonly type: 'holding'; readonly offset: number}
  | {readonly type: 'holding-once-more'; readonly offset: number}

export type ScrollPlace =
  | ScrollRest
  | {readonly type: 'travelling'}
  | {readonly type: 'detached'; readonly resume: ScrollRest}

export type ScrollEvent =
  | {readonly type: 'reader-took-it'; readonly offset: number}
  | {readonly type: 'wheel-reached-the-end'}
  | {
      readonly type: 'key-pressed'
      readonly key: string
      readonly shift: boolean
      readonly offset: number
      readonly distanceFromEnd: number
    }
  | {
      readonly type: 'scrolled'
      readonly offset: number
      readonly distanceFromEnd: number
      readonly pointerHeld: boolean
    }
  | {readonly type: 'content-grew'}
  | {readonly type: 'asked-for-the-end'; readonly animate: boolean}
  | {readonly type: 'command-settled'}
  | {readonly type: 'content-replaced'}
  | {readonly type: 'viewport-detached'}
  | {readonly type: 'viewport-attached'; readonly pointerHeld: boolean}

export type ScrollEffect =
  | {readonly type: 'write-the-end'}
  | {readonly type: 'glide-to-the-end'}
  | {readonly type: 'write-offset'; readonly offset: number}
  | {readonly type: 'cancel-the-command'}

export type ScrollStep = {readonly state: ScrollPlace; readonly effects: readonly ScrollEffect[]}

const KEYS_TOWARD_END = ['End', 'PageDown', 'ArrowDown']

const FOLLOWING: ScrollRest = {type: 'following'}
const TRAVELLING: Extract<ScrollPlace, {type: 'travelling'}> = {type: 'travelling'}

const WRITE_THE_END: ScrollEffect = {type: 'write-the-end'}
const GLIDE_TO_THE_END: ScrollEffect = {type: 'glide-to-the-end'}
const CANCEL_THE_COMMAND: ScrollEffect = {type: 'cancel-the-command'}

export const restsAtTheEnd: ScrollPlace = FOLLOWING

function restingOnTheEnd(distanceFromEnd: number): boolean {
  return distanceFromEnd <= SCROLL_END_THRESHOLD_PX
}

function keyAsksForTheEnd(event: {readonly key: string; readonly shift: boolean}): boolean {
  if (event.key === ' ') return !event.shift
  return KEYS_TOWARD_END.includes(event.key)
}

function takenAt(offset: number): ScrollRest {
  return {type: 'holding', offset}
}

function holdsOnceMore(offset: number): ScrollRest {
  return {type: 'holding-once-more', offset}
}

function asksForTheEnd(animate: boolean): ScrollStep {
  if (animate) return {state: TRAVELLING, effects: [GLIDE_TO_THE_END]}
  return {state: FOLLOWING, effects: [WRITE_THE_END]}
}

function resting(state: ScrollPlace): ScrollRest {
  if (state.type === 'holding' || state.type === 'holding-once-more') return state
  return FOLLOWING
}

function wakes(resume: ScrollRest): ScrollStep {
  if (resume.type === 'following') return {state: FOLLOWING, effects: [WRITE_THE_END]}
  return {state: resume, effects: [{type: 'write-offset', offset: resume.offset}]}
}

function detaches(state: ScrollPlace): ScrollStep {
  if (state.type === 'detached') return {state, effects: []}
  return {state: {type: 'detached', resume: resting(state)}, effects: []}
}

function whileDetached(state: Extract<ScrollPlace, {type: 'detached'}>, event: ScrollEvent): ScrollStep {
  if (event.type === 'viewport-attached' && !event.pointerHeld) return wakes(state.resume)
  if (event.type === 'content-replaced') return {state: {type: 'detached', resume: FOLLOWING}, effects: []}
  if (event.type === 'reader-took-it')
    return {state: {type: 'detached', resume: holdsOnceMore(event.offset)}, effects: []}
  return {state, effects: []}
}

function whileFollowing(event: ScrollEvent): ScrollStep {
  if (event.type === 'reader-took-it') return {state: holdsOnceMore(event.offset), effects: []}
  if (event.type === 'key-pressed')
    return keyAsksForTheEnd(event) ? {state: FOLLOWING, effects: []} : {state: holdsOnceMore(event.offset), effects: []}
  if (event.type === 'content-grew' || event.type === 'content-replaced' || event.type === 'asked-for-the-end')
    return {state: FOLLOWING, effects: [WRITE_THE_END]}
  if (event.type === 'viewport-detached') return detaches(FOLLOWING)
  return {state: FOLLOWING, effects: []}
}

type Holding = Extract<ScrollPlace, {type: 'holding' | 'holding-once-more'}>

function scrolledWhileHolding(state: Holding, event: Extract<ScrollEvent, {type: 'scrolled'}>): ScrollStep {
  if (!restingOnTheEnd(event.distanceFromEnd)) return {state: takenAt(event.offset), effects: []}
  if (state.type === 'holding-once-more') return {state: holdsOnceMore(event.offset), effects: []}
  return event.pointerHeld ? {state: takenAt(event.offset), effects: []} : {state: FOLLOWING, effects: []}
}

function askedWhileHolding(state: Holding, event: ScrollEvent): ScrollStep | undefined {
  if (event.type === 'wheel-reached-the-end') return {state: FOLLOWING, effects: []}
  if (event.type === 'asked-for-the-end') return asksForTheEnd(event.animate)
  if (event.type === 'key-pressed')
    return keyAsksForTheEnd(event) && restingOnTheEnd(event.distanceFromEnd)
      ? {state: FOLLOWING, effects: []}
      : {state: holdsOnceMore(event.offset), effects: []}
  return undefined
}

function whileHolding(state: Holding, event: ScrollEvent): ScrollStep {
  if (event.type === 'scrolled') return scrolledWhileHolding(state, event)
  if (event.type === 'reader-took-it') return {state: {...state, offset: event.offset}, effects: []}
  if (event.type === 'content-replaced') return {state: FOLLOWING, effects: [WRITE_THE_END]}
  if (event.type === 'viewport-detached') return detaches(state)
  return askedWhileHolding(state, event) ?? {state, effects: []}
}

function whileTravelling(event: ScrollEvent): ScrollStep {
  if (event.type === 'scrolled')
    return restingOnTheEnd(event.distanceFromEnd) && !event.pointerHeld
      ? {state: FOLLOWING, effects: []}
      : {state: TRAVELLING, effects: []}
  if (event.type === 'reader-took-it') return {state: holdsOnceMore(event.offset), effects: [CANCEL_THE_COMMAND]}
  if (event.type === 'key-pressed')
    return keyAsksForTheEnd(event)
      ? {state: TRAVELLING, effects: []}
      : {state: holdsOnceMore(event.offset), effects: [CANCEL_THE_COMMAND]}
  if (event.type === 'wheel-reached-the-end') return {state: FOLLOWING, effects: [CANCEL_THE_COMMAND]}
  if (event.type === 'content-replaced') return {state: FOLLOWING, effects: [CANCEL_THE_COMMAND, WRITE_THE_END]}
  if (event.type === 'command-settled') return {state: FOLLOWING, effects: [WRITE_THE_END]}
  if (event.type === 'asked-for-the-end') return asksForTheEnd(event.animate)
  if (event.type === 'viewport-detached') return detaches(TRAVELLING)
  return {state: TRAVELLING, effects: []}
}

export function transitionScroll(state: ScrollPlace, event: ScrollEvent): ScrollStep {
  if (state.type === 'detached') return whileDetached(state, event)
  if (state.type === 'holding' || state.type === 'holding-once-more') return whileHolding(state, event)
  if (state.type === 'travelling') return whileTravelling(event)
  return whileFollowing(event)
}
