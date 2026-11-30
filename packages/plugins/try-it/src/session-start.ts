import {Effect, SubscriptionRef} from 'effect'
import {z} from 'zod'
import {tryItErrors} from './errors/errors.js'

export type SessionStartState =
  | {readonly status: 'idle'}
  | {readonly status: 'starting'}
  | {readonly status: 'failed'; readonly message: string}
  | {readonly status: 'started'; readonly token: string}

const Started = z.object({token: z.uuid()})

function failed(cause: unknown): SessionStartState {
  if (cause instanceof Error) return {status: 'failed', message: cause.message}
  return {status: 'failed', message: tryItErrors.SESSION_NOT_STARTED().message}
}

function started(value: unknown): SessionStartState {
  const parsed = Started.safeParse(value)
  if (!parsed.success) return {status: 'failed', message: tryItErrors.SESSION_NOT_STARTED().message}
  return {status: 'started', token: parsed.data.token}
}

export const sessionStart = Effect.fn('try-it.session-start')(function* () {
  const state = yield* SubscriptionRef.make<SessionStartState>({status: 'idle'})
  const start = Effect.fn('try-it.session-start.run')(function* (begin: () => Promise<unknown>) {
    const current = yield* SubscriptionRef.get(state)
    if (current.status === 'starting' || current.status === 'started') return
    yield* SubscriptionRef.set(state, {status: 'starting'})
    const next = yield* Effect.tryPromise({try: begin, catch: failed}).pipe(
      Effect.match({onFailure: (refused) => refused, onSuccess: started}),
    )
    yield* SubscriptionRef.set(state, next)
  })
  return {state, start}
})
