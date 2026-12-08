import {expect} from 'vitest'
import {
  transitionGlide,
  type GlideEffect,
  type GlideEvent,
  type GlideState,
} from '../../src/styled/row-glide-machine.js'

type Step = {
  readonly event: GlideEvent<string>
  readonly state: GlideState<string>
  readonly effects: GlideEffect<string>[]
}

export function walkGlide(steps: readonly Step[]): void {
  steps.reduce<GlideState<string>>(
    (state, step) => {
      const next = transitionGlide(state, step.event)
      expect({event: step.event, state: next.state, effects: next.effects}).toEqual(step)
      return next.state
    },
    {type: 'hidden'},
  )
}
