import {canvasErrors} from './errors/canvas-errors.js'
import {Effect, Exit, Fiber, type ManagedRuntime, Scope, Stream, SubscriptionRef} from 'effect'
import {type Accessor, createContext, from, type JSX, onCleanup, untrack, useContext} from 'solid-js'

export type WhiteboardRuntime = ManagedRuntime.ManagedRuntime<never, never>

const WhiteboardRuntimeContext = createContext<WhiteboardRuntime>()

export function WhiteboardRuntimeProvider(props: {runtime: WhiteboardRuntime; children: JSX.Element}): JSX.Element {
  const runtime = untrack(() => props.runtime)
  return <WhiteboardRuntimeContext.Provider value={runtime}>{props.children}</WhiteboardRuntimeContext.Provider>
}

export function useWhiteboardRuntime(): WhiteboardRuntime {
  const runtime = useContext(WhiteboardRuntimeContext)
  if (!runtime) throw canvasErrors.RUNTIME_MISSING()
  return runtime
}

export function follow<A>(runtime: WhiteboardRuntime, ref: SubscriptionRef.SubscriptionRef<A>): Accessor<A> {
  return from<A>((set) => {
    const fiber = runtime.runFork(
      Stream.runForEach(SubscriptionRef.changes(ref), (value) => Effect.sync(() => set(() => value))),
    )
    return () => void runtime.runFork(Fiber.interrupt(fiber))
  }, SubscriptionRef.getUnsafe(ref))
}

export function runInOwnerScope<Value>(
  runtime: WhiteboardRuntime,
  effect: Effect.Effect<Value, never, Scope.Scope>,
): Value {
  const scope = Scope.forkUnsafe(runtime.scope)
  onCleanup(
    () => void Effect.runFork(Effect.forkIn(Scope.close(scope, Exit.void), runtime.scope, {startImmediately: true})),
  )
  return runtime.runSync(Scope.provide(effect, scope))
}
