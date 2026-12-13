import {createContext, createMemo, Show, useContext, type JSX, type ParentProps} from 'solid-js'
import {widgetErrors} from '@conciv/errors'

function readReady(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || !('ready' in value)) return true
  const ready = value.ready
  return typeof ready === 'function' ? ready() === true : ready === true
}

export function createSimpleContext<T, Props extends Record<string, unknown>>(
  input: {
    name: string
    init: ((props: Props) => T) | (() => T)
  } & (T extends {ready: unknown} ? {gate: boolean} : {gate?: boolean}),
) {
  const ctx = createContext<T>()

  return {
    context: ctx,
    provider: (props: ParentProps<Props>): JSX.Element => {
      const init = input.init(props)
      if (!(input.gate ?? true)) return <ctx.Provider value={init}>{props.children}</ctx.Provider>
      const ready = createMemo(() => readReady(init))
      return (
        <Show when={ready()}>
          <ctx.Provider value={init}>{props.children}</ctx.Provider>
        </Show>
      )
    },
    use(): T {
      const value = useContext(ctx)
      if (value === undefined) throw widgetErrors.OUTSIDE_PROVIDER({hook: `use${input.name}`, provider: input.name})
      return value
    },
  }
}
