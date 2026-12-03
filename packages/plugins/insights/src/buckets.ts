import {groupBy, sumBy} from 'es-toolkit'
import type {Range} from './format.js'

type BucketSize = {readonly unit: 'minute' | 'hour'; readonly step: number; readonly count: number}

export type Bucket = {readonly start: number; readonly value: number}

export const BUCKETS: Readonly<Record<Range, BucketSize>> = {
  '15m': {unit: 'minute', step: 1, count: 15},
  '1h': {unit: 'minute', step: 5, count: 12},
  '24h': {unit: 'hour', step: 1, count: 24},
  '7d': {unit: 'hour', step: 6, count: 28},
}

function alignBucket(range: Range, time: number): number {
  const size = BUCKETS[range]
  const date = new Date(time)
  date.setSeconds(0, 0)
  if (size.unit === 'minute') {
    date.setMinutes(Math.floor(date.getMinutes() / size.step) * size.step)
    return date.getTime()
  }
  date.setHours(Math.floor(date.getHours() / size.step) * size.step, 0)
  return date.getTime()
}

function shiftBucket(range: Range, start: number, by: number): number {
  const size = BUCKETS[range]
  const date = new Date(start)
  if (size.unit === 'minute') {
    date.setMinutes(date.getMinutes() + by * size.step)
    return date.getTime()
  }
  date.setHours(date.getHours() + by * size.step)
  return date.getTime()
}

export function bucketEnd(range: Range, start: number): number {
  return shiftBucket(range, start, 1)
}

function bucketStarts(range: Range, now: number): number[] {
  const last = alignBucket(range, now)
  const count = BUCKETS[range].count
  return Array.from({length: count}, (_, index) => shiftBucket(range, last, index - (count - 1)))
}

export function bucketize<T>(
  range: Range,
  now: number,
  items: readonly T[],
  readTime: (item: T) => number,
  readValue: (item: T) => number,
): Bucket[] {
  const starts = bucketStarts(range, now)
  const members = groupBy(items, (item) =>
    Math.max(
      0,
      starts.findLastIndex((start) => start <= readTime(item)),
    ),
  )
  return starts.map((start, index) => ({start, value: sumBy(members[index] ?? [], readValue)}))
}

const CLOCK = new Intl.DateTimeFormat(undefined, {hour: '2-digit', minute: '2-digit', hourCycle: 'h23'})
const DAY_CLOCK = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export function formatBucket(range: Range, start: number): string {
  return range === '7d' ? DAY_CLOCK.format(start) : CLOCK.format(start)
}

export function formatBucketSpan(range: Range, start: number): string {
  return `${formatBucket(range, start)}–${CLOCK.format(bucketEnd(range, start))}`
}
