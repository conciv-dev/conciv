import {SCROLL_END_THRESHOLD_PX} from './scroll-end.js'

export type ThreadScrollRest = {readonly type: 'following'} | {readonly type: 'holding'; readonly offset: number}

export type ThreadScroll =
  | ThreadScrollRest
  | {readonly type: 'travelling'}
  | {readonly type: 'detached'; readonly resume: ThreadScrollRest}

export type ThreadScrollEvent =
  | {readonly type: 'reader-took-it'; readonly offset: number}
  | {readonly type: 'wheel-reached-the-end'}
  | {
      readonly type: 'scrolled'
      readonly offset: number
      readonly distanceFromEnd: number
      readonly pointerHeld: boolean
    }
  | {readonly type: 'content-grew'}
  | {readonly type: 'rows-appended'}
  | {readonly type: 'asked-for-the-end'; readonly animate: boolean}
  | {readonly type: 'command-settled'}
  | {readonly type: 'thread-replaced'}
  | {readonly type: 'viewport-detached'}
  | {readonly type: 'viewport-attached'; readonly pointerHeld: boolean}

export type ThreadScrollEffect =
  | {readonly type: 'write-the-end'}
  | {readonly type: 'glide-to-the-end'}
  | {readonly type: 'write-offset'; readonly offset: number}
  | {readonly type: 'cancel-the-command'}

export type ThreadScrollStep = {readonly state: ThreadScroll; readonly effects: readonly ThreadScrollEffect[]}

const FOLLOWING: ThreadScrollRest = {type: 'following'}
const TRAVELLING: Extract<ThreadScroll, {type: 'travelling'}> = {type: 'travelling'}

const WRITE_THE_END: ThreadScrollEffect = {type: 'write-the-end'}
const GLIDE_TO_THE_END: ThreadScrollEffect = {type: 'glide-to-the-end'}
const CANCEL_THE_COMMAND: ThreadScrollEffect = {type: 'cancel-the-command'}

export const threadRestsAtTheEnd: ThreadScroll = FOLLOWING

export function threadFollowsTheEnd(state: ThreadScroll): boolean {
  return state.type === 'following'
}

function restingOnTheEnd(distanceFromEnd: number): boolean {
  return distanceFromEnd <= SCROLL_END_THRESHOLD_PX
}

function arrives(event: Extract<ThreadScrollEvent, {type: 'scrolled'}>): boolean {
  return restingOnTheEnd(event.distanceFromEnd) && !event.pointerHeld
}

function asksForTheEnd(animate: boolean): ThreadScrollStep {
  if (animate) return {state: TRAVELLING, effects: [GLIDE_TO_THE_END]}
  return {state: FOLLOWING, effects: [WRITE_THE_END]}
}

function resting(state: ThreadScroll): ThreadScrollRest {
  return state.type === 'holding' ? state : FOLLOWING
}

function wakes(resume: ThreadScrollRest): ThreadScrollStep {
  if (resume.type === 'holding') return {state: resume, effects: [{type: 'write-offset', offset: resume.offset}]}
  return {state: FOLLOWING, effects: [WRITE_THE_END]}
}

function detaches(state: ThreadScroll): ThreadScrollStep {
  if (state.type === 'detached') return {state, effects: []}
  return {state: {type: 'detached', resume: resting(state)}, effects: []}
}

function whileDetached(state: Extract<ThreadScroll, {type: 'detached'}>, event: ThreadScrollEvent): ThreadScrollStep {
  if (event.type === 'viewport-attached' && !event.pointerHeld) return wakes(state.resume)
  if (event.type === 'thread-replaced') return {state: {type: 'detached', resume: FOLLOWING}, effects: []}
  if (event.type === 'reader-took-it')
    return {state: {type: 'detached', resume: {type: 'holding', offset: event.offset}}, effects: []}
  return {state, effects: []}
}

function whileFollowing(event: ThreadScrollEvent): ThreadScrollStep {
  if (event.type === 'reader-took-it') return {state: {type: 'holding', offset: event.offset}, effects: []}
  if (event.type === 'content-grew' || event.type === 'rows-appended' || event.type === 'thread-replaced')
    return {state: FOLLOWING, effects: [WRITE_THE_END]}
  if (event.type === 'asked-for-the-end') return {state: FOLLOWING, effects: [WRITE_THE_END]}
  if (event.type === 'viewport-detached') return detaches(FOLLOWING)
  return {state: FOLLOWING, effects: []}
}

function whileHolding(state: Extract<ThreadScroll, {type: 'holding'}>, event: ThreadScrollEvent): ThreadScrollStep {
  if (event.type === 'scrolled')
    return arrives(event)
      ? {state: FOLLOWING, effects: []}
      : {state: {type: 'holding', offset: event.offset}, effects: []}
  if (event.type === 'reader-took-it') return {state: {type: 'holding', offset: event.offset}, effects: []}
  if (event.type === 'wheel-reached-the-end') return {state: FOLLOWING, effects: []}
  if (event.type === 'asked-for-the-end') return asksForTheEnd(event.animate)
  if (event.type === 'thread-replaced') return {state: FOLLOWING, effects: [WRITE_THE_END]}
  if (event.type === 'viewport-detached') return detaches(state)
  return {state, effects: []}
}

function whileTravelling(event: ThreadScrollEvent): ThreadScrollStep {
  if (event.type === 'scrolled')
    return arrives(event) ? {state: FOLLOWING, effects: []} : {state: TRAVELLING, effects: []}
  if (event.type === 'reader-took-it')
    return {state: {type: 'holding', offset: event.offset}, effects: [CANCEL_THE_COMMAND]}
  if (event.type === 'wheel-reached-the-end') return {state: FOLLOWING, effects: [CANCEL_THE_COMMAND]}
  if (event.type === 'thread-replaced') return {state: FOLLOWING, effects: [CANCEL_THE_COMMAND, WRITE_THE_END]}
  if (event.type === 'command-settled') return {state: FOLLOWING, effects: [WRITE_THE_END]}
  if (event.type === 'asked-for-the-end') return asksForTheEnd(event.animate)
  if (event.type === 'viewport-detached') return detaches(TRAVELLING)
  return {state: TRAVELLING, effects: []}
}

export function transitionThreadScroll(state: ThreadScroll, event: ThreadScrollEvent): ThreadScrollStep {
  if (state.type === 'detached') return whileDetached(state, event)
  if (state.type === 'holding') return whileHolding(state, event)
  if (state.type === 'travelling') return whileTravelling(event)
  return whileFollowing(event)
}
