import {from, observable, onCleanup, type Accessor} from 'solid-js'
import {Effect, Exit, Fiber, Queue, Scope, Stream, SubscriptionRef} from 'effect'

export function observableStream<Value>(values: ReturnType<typeof observable<Value>>): Stream.Stream<Value> {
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

export function follow<Value>(ref: SubscriptionRef.SubscriptionRef<Value>): Accessor<Value> {
  return from<Value>((set) => {
    const fiber = Effect.runFork(
      Stream.runForEach(SubscriptionRef.changes(ref), (value) => Effect.sync(() => set(() => value))),
    )
    return () => void Effect.runFork(Fiber.interrupt(fiber))
  }, SubscriptionRef.getUnsafe(ref))
}
