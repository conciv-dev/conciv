import {widgetErrors} from '@conciv/errors'
import {type createComponent, createContext, createMemo, type ParentProps, Show, useContext} from 'solid-js'

type SolidProps = Parameters<typeof createComponent>[1]

export function createSimpleContext<T, Props extends SolidProps>(
  input: {
    name: string
    init: ((input: Props) => T) | (() => T)
  } & (T extends {ready: unknown} ? {gate: boolean} : {gate?: boolean}),
) {
  const ctx = createContext<{readonly value: T}>()

  return {
    context: ctx,
    provider: (props: ParentProps<Props>) => {
      const held = {value: input.init(props)}
      const gate = input.gate ?? true

      const isReady = createMemo(() => {
        if (!gate) return true

        const ready = readReady(held.value)

        if (ready === undefined) return true

        return typeof ready === 'function' ? Boolean(ready()) : Boolean(ready)
      })

      return (
        <Show when={isReady()}>
          <ctx.Provider value={held}>{props.children}</ctx.Provider>
        </Show>
      )
    },
    use() {
      const held = useContext(ctx)

      if (!held) throw widgetErrors.OUTSIDE_PROVIDER({hook: `use${input.name}`, provider: input.name})

      return held.value
    },
  }
}

function readReady(value: unknown): unknown {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) return undefined

  return 'ready' in value ? value.ready : undefined
}
