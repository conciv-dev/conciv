import {SCROLL_END_THRESHOLD_PX} from './create-reader-input.js'

export type FollowState =
  | {readonly type: 'following'}
  | {readonly type: 'handed-over'}
  | {readonly type: 'reader-driving'}

export type FollowEvent =
  | {readonly type: 'key-pressed'; readonly key: string; readonly shift: boolean; readonly distanceFromEnd: number}
  | {readonly type: 'reader-took-it'}
  | {readonly type: 'wheel-reached-the-end'}
  | {readonly type: 'scrolled'; readonly distanceFromEnd: number}
  | {readonly type: 'lines-arrived'}

export type FollowEffect = {readonly type: 'show-the-newest-line'}

type FollowTransition = {readonly state: FollowState; readonly effects: readonly FollowEffect[]}

const KEYS_TOWARD_END = ['End', 'PageDown', 'ArrowDown']

const FOLLOWING: FollowState = {type: 'following'}
const HANDED_OVER: FollowState = {type: 'handed-over'}
const READER_DRIVING: FollowState = {type: 'reader-driving'}

export const followsTheNewestLine: FollowState = FOLLOWING

function keyAsksForTheEnd(event: {readonly key: string; readonly shift: boolean}): boolean {
  if (event.key === ' ') return !event.shift
  return KEYS_TOWARD_END.includes(event.key)
}

function restingOnTheEnd(distanceFromEnd: number): boolean {
  return distanceFromEnd <= SCROLL_END_THRESHOLD_PX
}

export function transitionFollow(state: FollowState, event: FollowEvent): FollowTransition {
  if (event.type === 'lines-arrived')
    return {state, effects: state.type === 'following' ? [{type: 'show-the-newest-line'}] : []}
  if (event.type === 'wheel-reached-the-end') return {state: FOLLOWING, effects: []}
  if (event.type === 'reader-took-it') return {state: HANDED_OVER, effects: []}
  if (event.type === 'key-pressed')
    return {
      state: keyAsksForTheEnd(event) && restingOnTheEnd(event.distanceFromEnd) ? FOLLOWING : HANDED_OVER,
      effects: [],
    }
  if (state.type === 'handed-over')
    return {state: restingOnTheEnd(event.distanceFromEnd) ? HANDED_OVER : READER_DRIVING, effects: []}
  if (state.type === 'reader-driving' && restingOnTheEnd(event.distanceFromEnd)) return {state: FOLLOWING, effects: []}
  return {state, effects: []}
}
