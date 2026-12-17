import {describe, expect, test} from 'vitest'
import {initial, transition} from '../../src/viewport-machine.js'

describe('the viewport state machine', () => {
  test('a second request supersedes the first, and the first answer is dropped when it lands late', () => {
    const first = transition(initial, {type: 'requested', size: {width: 390, height: 844}})
    expect(first.effects).toEqual([{type: 'apply', attempt: 1, size: {width: 390, height: 844}}])
    const second = transition(first.state, {type: 'requested', size: {width: 1280, height: 800}})
    expect(second.effects).toEqual([{type: 'apply', attempt: 2, size: {width: 1280, height: 800}}])
    expect(transition(second.state, {type: 'applied', attempt: 1, size: {width: 390, height: 844}})).toEqual({
      state: second.state,
      effects: [],
    })
    expect(
      transition(second.state, {type: 'applied', attempt: 2, size: {width: 1280, height: 800}}).state,
    ).toMatchObject({status: 'on', size: {width: 1280, height: 800}})
  })

  test('a failure reports and returns to off, and disposed absorbs everything after it', () => {
    const applying = transition(initial, {type: 'requested', size: {width: 390, height: 844}})
    const failed = transition(applying.state, {type: 'failed', attempt: 1, error: 'NO_RUNTIME'})
    expect(failed.state.status).toBe('off')
    expect(failed.effects).toEqual([{type: 'report-failed', error: 'NO_RUNTIME'}])
    const reapplying = transition(failed.state, {type: 'requested', size: {width: 390, height: 844}})
    const on = transition(reapplying.state, {type: 'applied', attempt: 2, size: {width: 390, height: 844}})
    const clearing = transition(on.state, {type: 'requested', size: null})
    const clearFailed = transition(clearing.state, {type: 'failed', attempt: 3, error: 'PAGE'})
    expect(clearFailed.state).toEqual({status: 'on', attempt: 3, size: {width: 390, height: 844}})
    expect(clearFailed.effects).toEqual([{type: 'report-failed', error: 'PAGE'}])
    expect(transition(clearFailed.state, {type: 'requested', size: null}).effects).toEqual([
      {type: 'clear', attempt: 4},
    ])
    const disposed = transition(clearFailed.state, {type: 'disposed'})
    expect(transition(disposed.state, {type: 'requested', size: {width: 390, height: 844}})).toEqual({
      state: disposed.state,
      effects: [],
    })
  })

  test('turning it off clears the page and lands in off, and an off page is not asked to clear again', () => {
    const applying = transition(initial, {type: 'requested', size: {width: 390, height: 844}})
    const on = transition(applying.state, {type: 'applied', attempt: 1, size: {width: 390, height: 844}})
    const clearing = transition(on.state, {type: 'requested', size: null})
    expect(clearing.state.status).toBe('clearing')
    expect(clearing.effects).toEqual([{type: 'clear', attempt: 2}])
    const off = transition(clearing.state, {type: 'applied', attempt: 2, size: null})
    expect(off).toEqual({state: {status: 'off', attempt: 2}, effects: []})
    expect(transition(off.state, {type: 'requested', size: null})).toEqual({state: off.state, effects: []})
  })
})
