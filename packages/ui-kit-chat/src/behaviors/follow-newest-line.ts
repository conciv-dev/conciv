import {wheelReachesEnd} from './wheel-reach.js'
import {createReaderInput} from './create-reader-input.js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {createResizeObserver} from '@solid-primitives/resize-observer'
import {
  restsAtTheEnd,
  type ScrollEffect,
  type ScrollEvent,
  type ScrollPlace,
  transitionScroll,
} from './follow-the-end-machine.js'

export function followNewestLine(view: {scroller: HTMLElement; content: HTMLElement; live: () => boolean}): void {
  const {scroller, content} = view
  let place: ScrollPlace = restsAtTheEnd
  const distanceFromEnd = () => scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight
  const show = (effect: ScrollEffect): void => {
    if (effect.type === 'write-the-end') scroller.scrollTop = scroller.scrollHeight
  }
  const dispatch = (event: ScrollEvent): void => {
    const next = transitionScroll(place, event)
    place = next.state
    next.effects.forEach(show)
  }
  const readInput = (event: Event): ScrollEvent =>
    event instanceof KeyboardEvent
      ? {
          type: 'key-pressed',
          key: event.key,
          shift: event.shiftKey,
          offset: scroller.scrollTop,
          distanceFromEnd: distanceFromEnd(),
        }
      : {type: 'reader-took-it', offset: scroller.scrollTop}
  const input = createReaderInput(() => scroller, {
    onInput: (event) => dispatch(readInput(event)),
    onWheel: (event, element) => {
      if (wheelReachesEnd(event, element)) dispatch({type: 'wheel-reached-the-end'})
    },
  })
  createResizeObserver(
    () => (view.live() ? content : []),
    () => dispatch({type: 'content-grew'}),
  )
  makeEventListener(
    scroller,
    'scroll',
    () =>
      dispatch({
        type: 'scrolled',
        offset: scroller.scrollTop,
        distanceFromEnd: distanceFromEnd(),
        pointerHeld: input.holding(),
      }),
    {passive: true},
  )
}
