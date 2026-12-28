import {
  createComponent,
  createContext,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  getOwner,
  on,
  onCleanup,
  runWithOwner,
  Show,
  untrack,
  useContext,
  type Accessor,
  type JSX,
  type ParentProps,
} from 'solid-js'
import {Exit, Layer, ManagedRuntime, Scope} from 'effect'
import {widgetErrors} from '@conciv/errors'
import type {Live} from './core.js'
import {isLiveAccessor, LifetimeContext, useLog, WidgetLogContext} from './internal.js'
import {usePlugin} from './solid.js'

type Falsy = undefined | null | false

export type KeyedSource = Accessor<unknown>

export type KeyedValue<S> =
  S extends Accessor<Live<infer T>> ? T : S extends Accessor<infer T> ? Exclude<T, Falsy> : never

type Run = {readonly value: unknown; readonly generation?: number} | undefined

type KeyedCallbacks = {
  run(value: unknown): void
  equals?(previous: unknown, next: unknown): boolean
  readonly otherwise?: () => void
}

/**
 * Runs `fn` once per key, like `<Show keyed>`: each active generation of a `Live` accessor, or each identity of a plain
 * accessor's value. Each run, and each run of `otherwise` while there is no key, has its own owner: its
 * `onCleanup` and its registrations end with it. This is the way plugin code runs side effects reactively; use it
 * only to sync with something outside Solid (the DOM, a widget, a subscription), never to set state from state.
 * Call it under an owner: in setup, or in a component.
 *
 * A plain accessor that builds an object, such as `{ directory, tab }`, gives a new key each time it reads, even when
 * every field is unchanged; pass `equals` to compare the fields that matter instead.
 *
 * @param source - A `Live` accessor from `ctx.use(token)`, or any accessor.
 * @param fn - Runs once per key with the source's value. It runs untracked.
 * @param options - What runs while there is no key, and when a plain accessor's new value is the same key.
 *
 * @example
 * ```ts
 * // Each provider generation: listen to its events; the listener ends with the generation.
 * createKeyed(ctx.use(Changes), (changes) => changes.watch(screen, "files"))
 * // A plain accessor: the picker runs while the tab is visible, and `otherwise` while it is not.
 * createKeyed(visible, startPicker, { otherwise: endPicker })
 * // An object source: lists again only when the directory or the tab changes.
 * createKeyed(() => ({ directory: file.root, tab: tab() }), (key) => void list(key), {
 *   equals: (previous, next) => previous.directory === next.directory && previous.tab === next.tab,
 * })
 * ```
 */
export function createKeyed<S extends KeyedSource>(
  source: S,
  fn: (value: KeyedValue<S>) => void,
  options?: {
    readonly otherwise?: () => void
    readonly equals?: (previous: KeyedValue<S>, next: KeyedValue<S>) => boolean
  },
) {
  const callbacks: KeyedCallbacks = {run: fn, equals: options?.equals, otherwise: options?.otherwise}
  keyed(source, callbacks)
}

/**
 * State that returns to `initial` on every routing visit of the current session (`MountedSession.visit`), e.g. a
 * selection to forget when the user leaves the session and comes back. Call it inside a contribution or setup: it
 * reads `usePlugin()`.
 *
 * @param initial - The value at the start of every visit.
 * @returns The value accessor and its setter, like `createSignal`.
 *
 * @example
 * ```ts
 * const [expanded, setExpanded] = createVisitState(false)
 * ```
 */
export function createVisitState<T>(initial: T) {
  const sessions = usePlugin().sessions
  const visit = () => sessions.current()?.visit

  const [state, setState] = createSignal<{readonly visit: object | undefined; readonly value: T}>({
    visit: undefined,
    value: initial,
  })

  const value = () => {
    const current = state()

    return current.visit !== undefined && current.visit === visit() ? current.value : initial
  }

  const set = (next: T) => void setState({visit: untrack(visit), value: next})

  return [value, set] as const
}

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

      return createComponent<{when: boolean; keyed?: false; children: JSX.Element}>(Show, {
        get when() {
          return isReady()
        },
        get children() {
          return createComponent(ctx.Provider, {
            value: held,
            get children() {
              return props.children
            },
          })
        },
      })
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

function keyed(read: KeyedSource, callbacks: KeyedCallbacks) {
  const active = activeRun(read, callbacks)
  const log = useLog()

  createRenderEffect(
    on(active, (current) => {
      const run = current === undefined ? callbacks.otherwise : () => callbacks.run(current.value)

      if (!run) return

      const lifetime = {ended: false}
      const scope = createRoot((dispose) => ({owner: getOwner(), dispose}))

      onCleanup(() => {
        lifetime.ended = true
        try {
          scope.dispose()
        } catch (error) {
          log.error({message: 'a keyed run failed to clean up', action: 'plugin', error})
        }
      })

      if (scope.owner) scope.owner.context = {...scope.owner.context, [LifetimeContext.id]: lifetime}
      runWithOwner(scope.owner, run)
    }),
  )
}

function activeRun(read: KeyedSource, callbacks: KeyedCallbacks): Accessor<Run> {
  if (isLiveAccessor(read)) {
    const generation = createMemo<Run>(
      () => {
        const value = read()

        return value.status === 'active' ? value : undefined
      },
      undefined,
      {equals: (previous, next) => previous?.generation === next?.generation},
    )

    return generation
  }

  const identity = createMemo<Run>(
    () => {
      const value = read()

      return value === undefined || value === null || value === false ? undefined : {value}
    },
    undefined,
    {
      equals: (previous, next) => {
        if (previous === undefined || next === undefined) return previous === next

        return previous.value === next.value || !!callbacks.equals?.(previous.value, next.value)
      },
    },
  )

  return identity
}

export function createScopedRuntime<R, E>(layer: Layer.Layer<R, E, never>) {
  const runtime = ManagedRuntime.make(layer.pipe(Layer.provideMerge(useContext(WidgetLogContext).layer)))
  const scope = runtime.runSync(Scope.make())
  onCleanup(() => void runtime.runPromise(Scope.close(scope, Exit.void)).finally(() => runtime.dispose()))
  return {runtime, scope}
}
