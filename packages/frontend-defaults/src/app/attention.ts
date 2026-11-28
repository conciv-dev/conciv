import {Effect, Fiber, Stream, SubscriptionRef} from 'effect'
import {from, type Accessor} from 'solid-js'

export type AttentionNotice = {
  readonly id: string
  readonly title: string
  readonly sessionId: string | undefined
  readonly until: 'settled' | 'seen'
}

export type Attention = {
  readonly notices: Accessor<readonly AttentionNotice[]>
  notify(notice: AttentionNotice): void
  clear(id: string): void
  seen(sessionId: string | null): void
}

function sameNotice(left: AttentionNotice, right: AttentionNotice): boolean {
  return (
    left.id === right.id &&
    left.title === right.title &&
    left.sessionId === right.sessionId &&
    left.until === right.until
  )
}

function seenOn(notice: AttentionNotice, sessionId: string | null): boolean {
  return notice.until === 'seen' && (notice.sessionId === undefined || notice.sessionId === sessionId)
}

export function createAttention(): Attention {
  const ref = Effect.runSync(SubscriptionRef.make<readonly AttentionNotice[]>([]))
  const notices = from<readonly AttentionNotice[]>((set) => {
    const following = Effect.runFork(
      Stream.runForEach(SubscriptionRef.changes(ref), (value) => Effect.sync(() => set(value))),
    )
    return () => void Effect.runFork(Fiber.interrupt(following))
  }, [])

  const notify = (notice: AttentionNotice) =>
    Effect.runSync(
      SubscriptionRef.update(ref, (current) =>
        current.some((entry) => sameNotice(entry, notice))
          ? current
          : [...current.filter((entry) => entry.id !== notice.id), notice],
      ),
    )

  return {
    notices,
    notify,
    clear: (id) => Effect.runSync(SubscriptionRef.update(ref, (current) => current.filter((entry) => entry.id !== id))),
    seen: (sessionId) =>
      Effect.runSync(SubscriptionRef.update(ref, (current) => current.filter((entry) => !seenOn(entry, sessionId)))),
  }
}
