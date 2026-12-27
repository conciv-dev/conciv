import {expect} from 'vitest'
import {
  restsAtTheEnd,
  transitionScroll,
  type ScrollEffect,
  type ScrollEvent,
  type ScrollPlace,
} from '../../src/behaviors/follow-the-end-machine.js'

type Step = {
  readonly event: ScrollEvent
  readonly state: ScrollPlace
  readonly effects: ScrollEffect[]
}

export function walkScroll(steps: readonly Step[], from: ScrollPlace = restsAtTheEnd): void {
  steps.reduce<ScrollPlace>((state, step) => {
    const next = transitionScroll(state, step.event)
    expect({event: step.event, state: next.state, effects: next.effects}).toEqual(step)
    return next.state
  }, from)
}
