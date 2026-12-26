import {Effect} from 'effect'

export function aborted(signal: AbortSignal | undefined): Effect.Effect<void> {
  if (signal === undefined) return Effect.never
  return Effect.callback<void>((resume) => {
    if (signal.aborted) return resume(Effect.void)
    const onAbort = () => resume(Effect.void)
    signal.addEventListener('abort', onAbort, {once: true})
    return Effect.sync(() => signal.removeEventListener('abort', onAbort))
  })
}
