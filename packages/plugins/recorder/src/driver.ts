type Transition<State, Command> = {readonly state: State; readonly effects: readonly Command[]}

export type Driver<State, Event> = {
  readonly current: () => State
  readonly dispatch: (event: Event) => void
  readonly subscribe: (listener: (state: State) => void) => () => void
}

export function createDriver<State, Event, Command>(options: {
  readonly initial: State
  readonly transition: (state: State, event: Event) => Transition<State, Command>
  readonly run: (command: Command) => void
}): Driver<State, Event> {
  let state = options.initial
  let dispatching = false
  const queued: Event[] = []
  const listeners = new Set<(state: State) => void>()
  const step = (event: Event): void => {
    const next = options.transition(state, event)
    state = next.state
    for (const listener of listeners) listener(state)
    for (const command of next.effects) options.run(command)
  }
  return {
    current: () => state,
    dispatch: (event) => {
      queued.push(event)
      if (dispatching) return
      dispatching = true
      try {
        for (let next = queued.shift(); next !== undefined; next = queued.shift()) step(next)
      } finally {
        dispatching = false
      }
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
  }
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve()
    const timer = setTimeout(done, ms)
    function done(): void {
      clearTimeout(timer)
      signal?.removeEventListener('abort', done)
      resolve()
    }
    signal?.addEventListener('abort', done, {once: true})
  })
}
