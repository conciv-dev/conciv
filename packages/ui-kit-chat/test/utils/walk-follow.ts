import {expect} from 'vitest'
import {
  followsTheNewestLine,
  transitionFollow,
  type FollowEffect,
  type FollowEvent,
  type FollowState,
} from '../../src/behaviors/follow-newest-line-machine.js'

type Step = {
  readonly event: FollowEvent
  readonly state: FollowState
  readonly effects: FollowEffect[]
}

export function walkFollow(steps: readonly Step[]): void {
  steps.reduce<FollowState>((state, step) => {
    const next = transitionFollow(state, step.event)
    expect({event: step.event, state: next.state, effects: next.effects}).toEqual(step)
    return next.state
  }, followsTheNewestLine)
}
