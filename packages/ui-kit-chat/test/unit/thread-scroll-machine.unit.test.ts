import {describe, it} from 'vitest'
import {walkThreadScroll} from '../utils/walk-thread-scroll.js'

describe('a reader keeps their place in a thread while a reply streams', () => {
  const held = {pointerHeld: true}
  const free = {pointerHeld: false}

  it('follows the end, holds where the reader stopped however much the stream grows, follows again when they come back to it, and takes a wheel that reaches the end as asking for it', () => {
    walkThreadScroll([
      {event: {type: 'content-grew'}, state: {type: 'following'}, effects: [{type: 'write-the-end'}]},
      {event: {type: 'reader-took-it', offset: 900}, state: {type: 'holding', offset: 900}, effects: []},
      {
        event: {type: 'scrolled', offset: 400, distanceFromEnd: 700, ...free},
        state: {type: 'holding', offset: 400},
        effects: [],
      },
      {event: {type: 'content-grew'}, state: {type: 'holding', offset: 400}, effects: []},
      {event: {type: 'rows-appended'}, state: {type: 'holding', offset: 400}, effects: []},
      {
        event: {type: 'scrolled', offset: 1100, distanceFromEnd: 0, ...held},
        state: {type: 'holding', offset: 1100},
        effects: [],
      },
      {event: {type: 'scrolled', offset: 1100, distanceFromEnd: 0, ...free}, state: {type: 'following'}, effects: []},
      {event: {type: 'content-grew'}, state: {type: 'following'}, effects: [{type: 'write-the-end'}]},
      {event: {type: 'reader-took-it', offset: 200}, state: {type: 'holding', offset: 200}, effects: []},
      {event: {type: 'wheel-reached-the-end'}, state: {type: 'following'}, effects: []},
      {event: {type: 'content-grew'}, state: {type: 'following'}, effects: [{type: 'write-the-end'}]},
    ])
  })
})

describe('a reader asks the thread for its end', () => {
  const free = {pointerHeld: false}

  it('glides there without the stream writing underneath, follows once the glide is seen to arrive, settles into following when it lands short, cuts instead of gliding under reduced motion, and gives the glide up the moment the reader scrolls', () => {
    walkThreadScroll(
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
        {event: {type: 'reader-took-it', offset: 500}, state: {type: 'holding', offset: 500}, effects: []},
        {
          event: {type: 'asked-for-the-end', animate: true},
          state: {type: 'travelling'},
          effects: [{type: 'glide-to-the-end'}],
        },
        {event: {type: 'command-settled'}, state: {type: 'following'}, effects: [{type: 'write-the-end'}]},
        {event: {type: 'reader-took-it', offset: 500}, state: {type: 'holding', offset: 500}, effects: []},
        {
          event: {type: 'asked-for-the-end', animate: false},
          state: {type: 'following'},
          effects: [{type: 'write-the-end'}],
        },
        {event: {type: 'reader-took-it', offset: 500}, state: {type: 'holding', offset: 500}, effects: []},
        {
          event: {type: 'asked-for-the-end', animate: true},
          state: {type: 'travelling'},
          effects: [{type: 'glide-to-the-end'}],
        },
        {
          event: {type: 'reader-took-it', offset: 320},
          state: {type: 'holding', offset: 320},
          effects: [{type: 'cancel-the-command'}],
        },
        {event: {type: 'content-grew'}, state: {type: 'holding', offset: 320}, effects: []},
      ],
      {type: 'holding', offset: 0},
    )
  })
})

describe('the thread leaves the document, or is replaced by another', () => {
  const held = {pointerHeld: true}
  const free = {pointerHeld: false}

  it('comes back to the offset the reader was holding, waits for a held pointer first, comes back at the end when it left mid-glide, and lands on the end whenever the thread itself is replaced', () => {
    walkThreadScroll(
      [
        {
          event: {type: 'viewport-detached'},
          state: {type: 'detached', resume: {type: 'holding', offset: 260}},
          effects: [],
        },
        {event: {type: 'content-grew'}, state: {type: 'detached', resume: {type: 'holding', offset: 260}}, effects: []},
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
        {event: {type: 'reader-took-it', offset: 480}, state: {type: 'holding', offset: 480}, effects: []},
        {event: {type: 'thread-replaced'}, state: {type: 'following'}, effects: [{type: 'write-the-end'}]},
        {event: {type: 'reader-took-it', offset: 120}, state: {type: 'holding', offset: 120}, effects: []},
        {
          event: {type: 'asked-for-the-end', animate: true},
          state: {type: 'travelling'},
          effects: [{type: 'glide-to-the-end'}],
        },
        {
          event: {type: 'thread-replaced'},
          state: {type: 'following'},
          effects: [{type: 'cancel-the-command'}, {type: 'write-the-end'}],
        },
      ],
      {type: 'holding', offset: 260},
    )
  })
})
