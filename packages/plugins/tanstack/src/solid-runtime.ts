import {observable, onCleanup, type Accessor} from 'solid-js'
import {Effect, Exit, Queue, Scope, Stream} from 'effect'

export function accessorStream<Value>(accessor: Accessor<Value>): Stream.Stream<Value> {
  const values = observable(accessor)
  return Stream.callback<Value>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => values.subscribe((value) => void Queue.offerUnsafe(queue, value))),
      (subscription) => Effect.sync(() => subscription.unsubscribe()),
    ),
  )
}

export function runInOwnerScope(effect: Effect.Effect<void, never, Scope.Scope>): void {
  const scope = Scope.makeUnsafe()
  onCleanup(() => void Effect.runFork(Scope.close(scope, Exit.void)))
  Effect.runSync(Effect.forkIn(Scope.provide(effect, scope), scope))
}
