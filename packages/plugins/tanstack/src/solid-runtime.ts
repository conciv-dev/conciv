import {from, onCleanup, type Accessor} from 'solid-js'
import {Effect, Exit, Fiber, Scope, Stream, SubscriptionRef} from 'effect'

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
