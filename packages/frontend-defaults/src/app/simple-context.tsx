import {createContext, createMemo, Show, useContext, type ParentProps, type Accessor} from 'solid-js'
import {widgetErrors} from '@conciv/errors'

export function createSimpleContext<T, Props extends Record<string, any>>(
  input: {
    name: string
    init: ((input: Props) => T) | (() => T)
  } & (T extends {ready: unknown} ? {gate: boolean} : {gate?: boolean}),
) {
  const ctx = createContext<T>()

  return {
    context: ctx,
    provider: (props: ParentProps<Props>) => {
      const init = input.init(props)
      const gate = input.gate ?? true

      const isReady = createMemo(() => {
        if (!gate) return true

        const ready = (init as {ready?: Accessor<boolean> | boolean}).ready

        return ready === undefined || (typeof ready === 'function' ? ready() : ready)
      })

      return (
        <Show when={isReady()}>
          <ctx.Provider value={init}>{props.children}</ctx.Provider>
        </Show>
      )
    },
    use() {
      const value = useContext(ctx)

      if (!value) throw widgetErrors.OUTSIDE_PROVIDER({hook: `use${input.name}`, provider: input.name})

      return value
    },
  }
}
