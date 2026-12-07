import {MIN_DELAY, type MinDelayTiming} from '@conciv/types/min-delay'

function delay(ms: number): Promise<'late'> {
  return new Promise((resolve) => setTimeout(() => resolve('late'), ms))
}

export async function minDelay<T>(work: Promise<T>, timing: MinDelayTiming = MIN_DELAY): Promise<T> {
  if (timing.minMs === 0) return work
  const settled: Promise<'settled'> = work.then(
    () => 'settled',
    () => 'settled',
  )
  if ((await Promise.race([settled, delay(timing.ms)])) === 'late') await Promise.all([settled, delay(timing.minMs)])
  return work
}
