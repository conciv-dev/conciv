import {expect} from 'vitest'
import {
  threadRestsAtTheEnd,
  transitionThreadScroll,
  type ThreadScroll,
  type ThreadScrollEffect,
  type ThreadScrollEvent,
} from '../../src/behaviors/thread-scroll-machine.js'

type Step = {
  readonly event: ThreadScrollEvent
  readonly state: ThreadScroll
  readonly effects: ThreadScrollEffect[]
}

export function walkThreadScroll(steps: readonly Step[], from: ThreadScroll = threadRestsAtTheEnd): void {
  steps.reduce<ThreadScroll>((state, step) => {
    const next = transitionThreadScroll(state, step.event)
    expect({event: step.event, state: next.state, effects: next.effects}).toEqual(step)
    return next.state
  }, from)
}
