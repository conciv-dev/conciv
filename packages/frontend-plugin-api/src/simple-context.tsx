import {createContext, createMemo, Show, useContext, type ParentProps} from 'solid-js'
import {widgetErrors} from '@conciv/errors'

/**
 * A context with its provider and its `use` hook, so a plugin does not hand-roll `createContext`, `useContext` and a
 * throw. `init` runs once per provider, with the provider's own props, under the provider's owner: call the other
 * hooks it needs there and register its `onCleanup`. `use` throws `use<name> called outside <name>` anywhere the
 * provider is not above the caller.
 *
 * Gated (the default), the provider renders its children only while the value's `ready` accessor is true, so a
 * consumer never reads a half-made value; pass `gate: false` for a value that is ready as soon as it is made.
 *
 * @param input - The provider's `name`, used in the error and the hook's message, its `init`, and the `gate`.
 * @returns `{context, provider, use}`: the Solid context, which holds the value in a box so that a falsy value is not
 * read as an absent provider, the provider component, and the hook.
 *
 * @example
 * ```ts
 * export const {use: useBoard, provider: BoardProvider} = createSimpleContext({
 *   name: "Board",
 *   gate: false,
 *   init: (props: {room: string}) => createBoard(props.room),
 * })
 * ```
 */
export function createSimpleContext<T, Props extends Record<string, any>>(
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

        const ready = readyOf(held.value)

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

function readyOf(value: unknown): unknown {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) return undefined

  return 'ready' in value ? value.ready : undefined
}
