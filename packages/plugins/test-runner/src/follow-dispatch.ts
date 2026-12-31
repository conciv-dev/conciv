import {batch} from 'solid-js'
import {TestRunnerFollowMachine} from './follow-machine.js'

export function createFollowDispatch(
  perform: (effect: TestRunnerFollowMachine.FollowEffect) => void | Promise<void>,
  report: (error: unknown) => void,
) {
  let state = TestRunnerFollowMachine.createFollowState()
  const queue: TestRunnerFollowMachine.FollowEvent[] = []
  const isolate = (run: () => void | Promise<void>) => void Promise.try(run).catch(report)

  const step = (event: TestRunnerFollowMachine.FollowEvent) => {
    const next = TestRunnerFollowMachine.transitionFollow(state, event)
    batch(() => {
      state = next.state
      next.effects.forEach((effect) => isolate(() => perform(effect)))
    })
  }

  return (event: TestRunnerFollowMachine.FollowEvent) => {
    if (queue.push(event) > 1) return
    for (const pending of queue) isolate(() => step(pending))
    queue.length = 0
  }
}
