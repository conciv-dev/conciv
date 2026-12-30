import {describe, expect, it} from 'vitest'
import {walkScroll} from '../utils/walk-scroll.js'
import {SCROLL_END_THRESHOLD_PX} from '../../src/behaviors/scroll-end.js'
import {type ScrollPlace, transitionScroll} from '../../src/behaviors/follow-the-end-machine.js'

describe('a reader takes a scroller that is following its end, and gives it back', () => {
  const held = {pointerHeld: true}
  const free = {pointerHeld: false}

  it('writes the end as content grows, holds where a pointer left it however much the stream grows, and follows again on a scroll that rests at the end with nothing held', () => {
    walkScroll([
      {event: {type: 'content-grew'}, state: {type: 'following'}, effects: [{type: 'write-the-end'}]},
      {event: {type: 'reader-took-it', offset: 900}, state: {type: 'holding-once-more', offset: 900}, effects: []},
      {
        event: {type: 'scrolled', offset: 400, distanceFromEnd: 700, ...free},
        state: {type: 'holding', offset: 400},
        effects: [],
      },
      {event: {type: 'content-grew'}, state: {type: 'holding', offset: 400}, effects: []},
      {
        event: {type: 'scrolled', offset: 1100, distanceFromEnd: 0, ...held},
        state: {type: 'holding', offset: 1100},
        effects: [],
      },
      {event: {type: 'scrolled', offset: 1100, distanceFromEnd: 0, ...free}, state: {type: 'following'}, effects: []},
      {event: {type: 'content-grew'}, state: {type: 'following'}, effects: [{type: 'write-the-end'}]},
      {event: {type: 'reader-took-it', offset: 200}, state: {type: 'holding-once-more', offset: 200}, effects: []},
      {event: {type: 'wheel-reached-the-end'}, state: {type: 'following'}, effects: []},
      {event: {type: 'content-grew'}, state: {type: 'following'}, effects: [{type: 'write-the-end'}]},
    ])
  })

  it('waits for a key-dropped scroller to leave the end before it follows again, because the first scroll of a smooth key scroll still reports the offset it started from', () => {
    walkScroll([
      {
        event: {type: 'key-pressed', key: 'PageUp', shift: false, offset: 900, distanceFromEnd: 0},
        state: {type: 'holding-once-more', offset: 900},
        effects: [],
      },
      {
        event: {type: 'scrolled', offset: 900, distanceFromEnd: 0, ...free},
        state: {type: 'holding-once-more', offset: 900},
        effects: [],
      },
      {event: {type: 'content-grew'}, state: {type: 'holding-once-more', offset: 900}, effects: []},
      {
        event: {type: 'scrolled', offset: 500, distanceFromEnd: 400, ...free},
        state: {type: 'holding', offset: 500},
        effects: [],
      },
      {event: {type: 'scrolled', offset: 900, distanceFromEnd: 0, ...free}, state: {type: 'following'}, effects: []},
      {
        event: {type: 'key-pressed', key: 'End', shift: false, offset: 900, distanceFromEnd: 0},
        state: {type: 'following'},
        effects: [],
      },
      {event: {type: 'content-grew'}, state: {type: 'following'}, effects: [{type: 'write-the-end'}]},
    ])
  })
})

describe('a reader asks a scroller for its end', () => {
  const free = {pointerHeld: false}

  it('glides there without growth writing underneath, follows once the glide is seen to arrive, settles into following when it lands short, cuts instead of gliding under reduced motion, and gives the glide up the moment the reader scrolls', () => {
    walkScroll(
      [
        {
          event: {type: 'asked-for-the-end', animate: true},
          state: {type: 'travelling'},
          effects: [{type: 'glide-to-the-end'}],
        },
        {event: {type: 'content-grew'}, state: {type: 'travelling'}, effects: []},
        {
          event: {type: 'scrolled', offset: 700, distanceFromEnd: 300, ...free},
          state: {type: 'travelling'},
          effects: [],
        },
        {event: {type: 'scrolled', offset: 1000, distanceFromEnd: 0, ...free}, state: {type: 'following'}, effects: []},
        {event: {type: 'content-grew'}, state: {type: 'following'}, effects: [{type: 'write-the-end'}]},
        {event: {type: 'reader-took-it', offset: 500}, state: {type: 'holding-once-more', offset: 500}, effects: []},
        {
          event: {type: 'asked-for-the-end', animate: true},
          state: {type: 'travelling'},
          effects: [{type: 'glide-to-the-end'}],
        },
        {event: {type: 'command-settled'}, state: {type: 'following'}, effects: [{type: 'write-the-end'}]},
        {event: {type: 'reader-took-it', offset: 500}, state: {type: 'holding-once-more', offset: 500}, effects: []},
        {
          event: {type: 'asked-for-the-end', animate: false},
          state: {type: 'following'},
          effects: [{type: 'write-the-end'}],
        },
        {event: {type: 'reader-took-it', offset: 500}, state: {type: 'holding-once-more', offset: 500}, effects: []},
        {
          event: {type: 'asked-for-the-end', animate: true},
          state: {type: 'travelling'},
          effects: [{type: 'glide-to-the-end'}],
        },
        {
          event: {type: 'reader-took-it', offset: 320},
          state: {type: 'holding-once-more', offset: 320},
          effects: [{type: 'cancel-the-command'}],
        },
        {event: {type: 'content-grew'}, state: {type: 'holding-once-more', offset: 320}, effects: []},
      ],
      {type: 'holding', offset: 0},
    )
  })
})

describe('a scroller leaves the document, or its content is replaced', () => {
  const held = {pointerHeld: true}
  const free = {pointerHeld: false}

  it('comes back to the offset the reader was holding, waits for a held pointer first, comes back at the end when it left mid-glide, and lands on the end whenever the content itself is replaced', () => {
    walkScroll(
      [
        {
          event: {type: 'viewport-detached'},
          state: {type: 'detached', resume: {type: 'holding', offset: 260}},
          effects: [],
        },
        {
          event: {type: 'content-grew'},
          state: {type: 'detached', resume: {type: 'holding', offset: 260}},
          effects: [],
        },
        {
          event: {type: 'viewport-attached', ...held},
          state: {type: 'detached', resume: {type: 'holding', offset: 260}},
          effects: [],
        },
        {
          event: {type: 'viewport-attached', ...free},
          state: {type: 'holding', offset: 260},
          effects: [{type: 'write-offset', offset: 260}],
        },
        {
          event: {type: 'asked-for-the-end', animate: true},
          state: {type: 'travelling'},
          effects: [{type: 'glide-to-the-end'}],
        },
        {event: {type: 'viewport-detached'}, state: {type: 'detached', resume: {type: 'following'}}, effects: []},
        {event: {type: 'viewport-attached', ...free}, state: {type: 'following'}, effects: [{type: 'write-the-end'}]},
        {event: {type: 'reader-took-it', offset: 480}, state: {type: 'holding-once-more', offset: 480}, effects: []},
        {event: {type: 'content-replaced'}, state: {type: 'following'}, effects: [{type: 'write-the-end'}]},
        {event: {type: 'reader-took-it', offset: 120}, state: {type: 'holding-once-more', offset: 120}, effects: []},
        {
          event: {type: 'asked-for-the-end', animate: true},
          state: {type: 'travelling'},
          effects: [{type: 'glide-to-the-end'}],
        },
        {
          event: {type: 'content-replaced'},
          state: {type: 'following'},
          effects: [{type: 'cancel-the-command'}, {type: 'write-the-end'}],
        },
      ],
      {type: 'holding', offset: 260},
    )
  })
})

describe('a reader presses a key in a scroller that follows an end', () => {
  const OFFSET = 700
  const HOLDING: ScrollPlace = {type: 'holding', offset: OFFSET}
  const FOLLOWING: ScrollPlace = {type: 'following'}
  const handedOver = {state: {type: 'holding-once-more', offset: OFFSET}, effects: []}
  const keepsTheEnd = {state: {type: 'following'}, effects: []}

  it.each([
    {key: 'End', shift: false, asks: true},
    {key: 'PageDown', shift: false, asks: true},
    {key: 'ArrowDown', shift: false, asks: true},
    {key: ' ', shift: false, asks: true},
    {key: ' ', shift: true, asks: false},
    {key: 'Home', shift: false, asks: false},
    {key: 'PageUp', shift: false, asks: false},
    {key: 'ArrowUp', shift: false, asks: false},
  ])(
    '$key with shift $shift asks for the end: $asks, takes it back from a hold only while the hold rests on the end, and never drops an end it already follows',
    ({key, shift, asks}) => {
      const press = (state: ScrollPlace, distanceFromEnd: number) =>
        transitionScroll(state, {type: 'key-pressed', key, shift, offset: OFFSET, distanceFromEnd})
      expect(press(HOLDING, SCROLL_END_THRESHOLD_PX)).toEqual(asks ? keepsTheEnd : handedOver)
      expect(press(HOLDING, 200)).toEqual(handedOver)
      expect(press(FOLLOWING, 200)).toEqual(asks ? keepsTheEnd : handedOver)
    },
  )
})
