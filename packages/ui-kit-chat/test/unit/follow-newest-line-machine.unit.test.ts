import {describe, expect, it} from 'vitest'
import {transitionFollow} from '../../src/behaviors/follow-newest-line-machine.js'
import {walkFollow} from '../utils/walk-follow.js'

describe('a reader takes the scroller of a live code block and gives it back', () => {
  it('follows new lines, holds through a one-pixel first move, follows again at the end, and hands over to a pointer until a wheel reaches the end', () => {
    walkFollow([
      {event: {type: 'lines-arrived'}, state: {type: 'following'}, effects: [{type: 'show-the-newest-line'}]},
      {
        event: {type: 'key-pressed', key: 'Home', shift: false, distanceFromEnd: 0},
        state: {type: 'handed-over'},
        effects: [],
      },
      {event: {type: 'scrolled', distanceFromEnd: 0}, state: {type: 'handed-over'}, effects: []},
      {event: {type: 'scrolled', distanceFromEnd: 1}, state: {type: 'handed-over'}, effects: []},
      {event: {type: 'scrolled', distanceFromEnd: 2}, state: {type: 'reader-driving'}, effects: []},
      {event: {type: 'lines-arrived'}, state: {type: 'reader-driving'}, effects: []},
      {event: {type: 'scrolled', distanceFromEnd: 600}, state: {type: 'reader-driving'}, effects: []},
      {event: {type: 'scrolled', distanceFromEnd: 1}, state: {type: 'following'}, effects: []},
      {event: {type: 'lines-arrived'}, state: {type: 'following'}, effects: [{type: 'show-the-newest-line'}]},
      {event: {type: 'reader-took-it'}, state: {type: 'handed-over'}, effects: []},
      {event: {type: 'lines-arrived'}, state: {type: 'handed-over'}, effects: []},
      {event: {type: 'scrolled', distanceFromEnd: 300}, state: {type: 'reader-driving'}, effects: []},
      {event: {type: 'reader-took-it'}, state: {type: 'handed-over'}, effects: []},
      {event: {type: 'wheel-reached-the-end'}, state: {type: 'following'}, effects: []},
      {event: {type: 'lines-arrived'}, state: {type: 'following'}, effects: [{type: 'show-the-newest-line'}]},
    ])
  })
})

describe('a reader presses a key in a live code block', () => {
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
    '$key with shift $shift at the end asks for the newest line: $asks, and away from it never does',
    ({key, shift, asks}) => {
      const atTheEnd = transitionFollow({type: 'reader-driving'}, {type: 'key-pressed', key, shift, distanceFromEnd: 1})
      expect(atTheEnd.state).toEqual({type: asks ? 'following' : 'handed-over'})
      const aboveTheEnd = transitionFollow({type: 'following'}, {type: 'key-pressed', key, shift, distanceFromEnd: 200})
      expect(aboveTheEnd.state).toEqual({type: 'handed-over'})
    },
  )
})
