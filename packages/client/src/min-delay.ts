import {MIN_DELAY, type MinDelayTiming} from '@conciv/types/min-delay'

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<'late'>((resolve, reject) => {
    signal?.throwIfAborted()
    const onAbort = () => {
      clearTimeout(timer)
      reject(signal?.reason)
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve('late')
    }, ms)
    signal?.addEventListener('abort', onAbort, {once: true})
  })
}

export async function minDelay<T>(work: Promise<T>, timing: MinDelayTiming = MIN_DELAY): Promise<T> {
  const {ms, minMs, signal} = timing
  if (minMs === 0) return work
  const settled: Promise<'settled'> = work.then(
    () => 'settled',
    () => 'settled',
  )
  const threshold = new AbortController()
  const until = signal ? AbortSignal.any([signal, threshold.signal]) : threshold.signal
  const winner = await Promise.race([settled, sleep(ms, until)])
  threshold.abort()
  if (winner === 'late') await Promise.all([settled, sleep(minMs, signal)])
  return work
}
