export type PendingTiming = {readonly ms: number; readonly minMs: number}

export const PENDING: PendingTiming = {ms: 300, minMs: 500}

function delay(ms: number): Promise<'late'> {
  return new Promise((resolve) => setTimeout(() => resolve('late'), ms))
}

export async function pending<T>(work: Promise<T>, timing: PendingTiming = PENDING): Promise<T> {
  const settled: Promise<'settled'> = work.then(
    () => 'settled',
    () => 'settled',
  )
  if ((await Promise.race([settled, delay(timing.ms)])) === 'late') await Promise.all([settled, delay(timing.minMs)])
  return work
}
