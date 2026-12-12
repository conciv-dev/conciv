import {delay, noop} from 'es-toolkit'
import {onCleanup} from 'solid-js'

const RETRY_MAX_WAIT_MS = 10_000

export function ownerSignal(): AbortSignal {
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  return controller.signal
}

function backoffMs(baseMs: number, attempt: number): number {
  const capped = Math.min(baseMs * 2 ** (attempt - 1), RETRY_MAX_WAIT_MS)
  const random = Math.random()
  return capped * 0.8 * (1 - random) + capped * 1.2 * random
}

export async function retrying<A>(
  attemptOnce: () => Promise<A>,
  options: {baseMs: number; signal: AbortSignal; failed: (error: unknown) => void},
): Promise<A | undefined> {
  for (let attempt = 1; !options.signal.aborted; attempt++) {
    try {
      return await attemptOnce()
    } catch (error) {
      if (options.signal.aborted) return undefined
      options.failed(error)
      await delay(backoffMs(options.baseMs, attempt), {signal: options.signal}).catch(noop)
    }
  }
  return undefined
}

export function queuedDispatch<Event>(step: (event: Event) => void): (event: Event) => void {
  const queued: Event[] = []
  let dispatching = false
  return (event) => {
    queued.push(event)
    if (dispatching) return
    dispatching = true
    try {
      for (let next = queued.shift(); next !== undefined; next = queued.shift()) step(next)
    } finally {
      dispatching = false
    }
  }
}
