import {describe, it} from 'vitest'
import {walkGlide} from '../utils/walk-glide.js'

describe('the mouse moves over the rows of an area', () => {
  it('fades in on the first row, glides between rows, holds over a gap, dims over a plain line and hides on leaving', () => {
    walkGlide([
      {
        event: {type: 'row-entered', row: 'header', moved: true},
        state: {type: 'shown', row: 'header'},
        effects: [{type: 'place', row: 'header', glide: false}, {type: 'show'}, {type: 'follow-layout', on: true}],
      },
      {event: {type: 'row-entered', row: 'header', moved: true}, state: {type: 'shown', row: 'header'}, effects: []},
      {event: {type: 'gap-entered'}, state: {type: 'shown', row: 'header'}, effects: []},
      {
        event: {type: 'row-entered', row: 'read', moved: true},
        state: {type: 'shown', row: 'read'},
        effects: [{type: 'place', row: 'read', glide: true}],
      },
      {event: {type: 'plain-line-entered'}, state: {type: 'dimmed', row: 'read'}, effects: [{type: 'dim'}]},
      {event: {type: 'plain-line-entered'}, state: {type: 'dimmed', row: 'read'}, effects: []},
      {event: {type: 'gap-entered'}, state: {type: 'dimmed', row: 'read'}, effects: []},
      {
        event: {type: 'row-entered', row: 'read', moved: true},
        state: {type: 'shown', row: 'read'},
        effects: [{type: 'show'}],
      },
      {event: {type: 'plain-line-entered'}, state: {type: 'dimmed', row: 'read'}, effects: [{type: 'dim'}]},
      {
        event: {type: 'row-entered', row: 'edit', moved: true},
        state: {type: 'shown', row: 'edit'},
        effects: [{type: 'place', row: 'edit', glide: true}, {type: 'show'}],
      },
      {
        event: {type: 'area-left'},
        state: {type: 'hidden'},
        effects: [{type: 'hide'}, {type: 'follow-layout', on: false}],
      },
      {event: {type: 'area-left'}, state: {type: 'hidden'}, effects: []},
      {event: {type: 'gap-entered'}, state: {type: 'hidden'}, effects: []},
      {event: {type: 'plain-line-entered'}, state: {type: 'hidden'}, effects: []},
      {
        event: {type: 'row-entered', row: 'edit', moved: true},
        state: {type: 'shown', row: 'edit'},
        effects: [{type: 'place', row: 'edit', glide: false}, {type: 'show'}, {type: 'follow-layout', on: true}],
      },
    ])
  })
})

describe('the keyboard moves focus through an area', () => {
  it('shows the focused row, glides to the next, hides on a focused non-row, and on leaving unless hovered', () => {
    walkGlide([
      {
        event: {type: 'focus-entered', row: 'header'},
        state: {type: 'shown', row: 'header'},
        effects: [{type: 'place', row: 'header', glide: false}, {type: 'show'}, {type: 'follow-layout', on: true}],
      },
      {
        event: {type: 'focus-entered', row: 'read'},
        state: {type: 'shown', row: 'read'},
        effects: [{type: 'place', row: 'read', glide: true}],
      },
      {event: {type: 'focus-left', hovered: true}, state: {type: 'shown', row: 'read'}, effects: []},
      {
        event: {type: 'focus-left', hovered: false},
        state: {type: 'hidden'},
        effects: [{type: 'hide'}, {type: 'follow-layout', on: false}],
      },
      {
        event: {type: 'focus-entered', row: 'read'},
        state: {type: 'shown', row: 'read'},
        effects: [{type: 'place', row: 'read', glide: false}, {type: 'show'}, {type: 'follow-layout', on: true}],
      },
      {
        event: {type: 'focus-entered', row: undefined},
        state: {type: 'hidden'},
        effects: [{type: 'hide'}, {type: 'follow-layout', on: false}],
      },
      {event: {type: 'focus-left', hovered: false}, state: {type: 'hidden'}, effects: []},
    ])
  })
})

describe('the layout moves under a shown row', () => {
  it('follows the row without a glide, dimmed or not, lands on the row content moves under a still pointer without a glide, and hides once the row is gone', () => {
    walkGlide([
      {event: {type: 'layout-changed'}, state: {type: 'hidden'}, effects: []},
      {
        event: {type: 'row-entered', row: 'read', moved: true},
        state: {type: 'shown', row: 'read'},
        effects: [{type: 'place', row: 'read', glide: false}, {type: 'show'}, {type: 'follow-layout', on: true}],
      },
      {
        event: {type: 'layout-changed'},
        state: {type: 'shown', row: 'read'},
        effects: [{type: 'place', row: 'read', glide: false}],
      },
      {
        event: {type: 'row-entered', row: 'edit', moved: false},
        state: {type: 'shown', row: 'edit'},
        effects: [{type: 'place', row: 'edit', glide: false}],
      },
      {event: {type: 'plain-line-entered'}, state: {type: 'dimmed', row: 'edit'}, effects: [{type: 'dim'}]},
      {
        event: {type: 'row-entered', row: 'read', moved: false},
        state: {type: 'shown', row: 'read'},
        effects: [{type: 'place', row: 'read', glide: false}, {type: 'show'}],
      },
      {event: {type: 'plain-line-entered'}, state: {type: 'dimmed', row: 'read'}, effects: [{type: 'dim'}]},
      {
        event: {type: 'layout-changed'},
        state: {type: 'dimmed', row: 'read'},
        effects: [{type: 'place', row: 'read', glide: false}],
      },
      {
        event: {type: 'row-gone'},
        state: {type: 'hidden'},
        effects: [{type: 'hide'}, {type: 'follow-layout', on: false}],
      },
      {event: {type: 'row-gone'}, state: {type: 'hidden'}, effects: []},
    ])
  })
})
