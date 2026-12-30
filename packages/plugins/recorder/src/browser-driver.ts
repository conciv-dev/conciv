import {type Accessor, batch, createSignal, getOwner, runWithOwner, untrack} from 'solid-js'

type MachineTransition<State, Command> = {readonly state: State; readonly effects: readonly Command[]}

export type BrowserDriver<State, Event> = {
  readonly state: Accessor<State>
  readonly dispatch: (event: Event) => void
}

export function makeMachineDriver<State, Event, Command>(options: {
  readonly initial: State
  readonly transition: (state: State, event: Event) => MachineTransition<State, Command>
  readonly run: (command: Command) => void
}): BrowserDriver<State, Event> {
  const owner = getOwner()
  const [state, setState] = createSignal<State>(options.initial)

  return {
    state,
    dispatch: (event) => {
      const previous = untrack(state)
      const next = options.transition(previous, event)

      batch(() => {
        if (next.state !== previous) setState(() => next.state)
        for (const command of next.effects) runWithOwner(owner, () => options.run(command))
      })
    },
  }
}
