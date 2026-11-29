import {Effect, SubscriptionRef} from 'effect'

export type Transition<State, Command> = {readonly state: State; readonly effects: readonly Command[]}

export type MachineDriver<State, Event, Command> = {
  readonly state: SubscriptionRef.SubscriptionRef<State>
  readonly dispatch: (event: Event) => Effect.Effect<readonly Command[]>
}

export function makeMachineDriver<State, Event, Command>(options: {
  readonly initial: State
  readonly transition: (state: State, event: Event) => Transition<State, Command>
}): Effect.Effect<MachineDriver<State, Event, Command>> {
  return Effect.map(SubscriptionRef.make(options.initial), (state) => ({
    state,
    dispatch: (event: Event) =>
      SubscriptionRef.modify(state, (current) => {
        const next = options.transition(current, event)
        return [next.effects, next.state]
      }),
  }))
}
