import {createResizeObserver} from '@solid-primitives/resize-observer'
import {makeEventListener} from '@solid-primitives/event-listener'
import {createReaderInput} from './create-reader-input.js'
import {wheelReachesEnd} from './wheel-reach.js'
import {
  followsTheNewestLine,
  transitionFollow,
  type FollowEffect,
  type FollowEvent,
} from './follow-newest-line-machine.js'

export function followNewestLine(view: {scroller: HTMLElement; content: HTMLElement; live: () => boolean}): void {
  const {scroller, content} = view
  let follow = followsTheNewestLine
  const distanceFromEnd = () => scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight
  const show = (effect: FollowEffect): void => {
    if (effect.type === 'show-the-newest-line') scroller.scrollTop = scroller.scrollHeight
  }
  const dispatch = (event: FollowEvent): void => {
    const next = transitionFollow(follow, event)
    follow = next.state
    next.effects.forEach(show)
  }
  const readInput = (event: Event): FollowEvent =>
    event instanceof KeyboardEvent
      ? {type: 'key-pressed', key: event.key, shift: event.shiftKey, distanceFromEnd: distanceFromEnd()}
      : {type: 'reader-took-it'}
  createReaderInput(() => scroller, {
    onInput: (event) => dispatch(readInput(event)),
    onWheel: (event, element) => {
      if (wheelReachesEnd(event, element)) dispatch({type: 'wheel-reached-the-end'})
    },
  })
  createResizeObserver(
    () => (view.live() ? content : []),
    () => dispatch({type: 'lines-arrived'}),
  )
  makeEventListener(scroller, 'scroll', () => dispatch({type: 'scrolled', distanceFromEnd: distanceFromEnd()}), {
    passive: true,
  })
}
