import type {LogsQueryInput} from '@conciv/protocol'
import type {Range} from './rpc.js'

type BucketSize = {
  readonly step: number
  readonly count: number
  readonly bucket: NonNullable<LogsQueryInput['bucket']>
}

const BUCKETS: Readonly<Record<Range, BucketSize>> = {
  '15m': {step: 60_000, count: 15, bucket: '1m'},
  '1h': {step: 300_000, count: 12, bucket: '5m'},
  '24h': {step: 3_600_000, count: 24, bucket: '1h'},
  '7d': {step: 21_600_000, count: 28, bucket: '1h'},
}

export type Scope = {
  readonly since: number
  readonly until: number
  readonly step: number
  readonly bucket: BucketSize['bucket']
  readonly starts: readonly number[]
}

export function readScope(range: Range, now: number): Scope {
  const {step, count, bucket} = BUCKETS[range]
  const open = Math.floor(now / step) * step
  const since = open - (count - 1) * step
  return {
    since,
    until: open + step - 1,
    step,
    bucket,
    starts: Array.from({length: count}, (_, index) => since + index * step),
  }
}

export function openScope(scope: Scope): Scope {
  const open = scope.until + 1 - scope.step
  return {...scope, since: open, starts: [open]}
}

export function bucketStart(scope: Scope, time: number): number | undefined {
  if (time < scope.since || time > scope.until) return undefined
  return scope.since + Math.floor((time - scope.since) / scope.step) * scope.step
}
