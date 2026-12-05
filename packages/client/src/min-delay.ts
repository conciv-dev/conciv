import {MIN_DELAY, type MinDelayTiming} from '@conciv/types/min-delay'

function delay(ms: number): Promise<'late'> {
  return new Promise((resolve) => setTimeout(() => resolve('late'), ms))
}

function underTestRunner(): boolean {
  return import.meta.env?.MODE === 'test' || globalThis.process?.env?.VITEST !== undefined
}

export async function minDelay<T>(work: Promise<T>, timing: MinDelayTiming = MIN_DELAY): Promise<T> {
  if (timing === MIN_DELAY && underTestRunner()) return work
  const settled: Promise<'settled'> = work.then(
    () => 'settled',
    () => 'settled',
  )
  if ((await Promise.race([settled, delay(timing.ms)])) === 'late') await Promise.all([settled, delay(timing.minMs)])
  return work
}
