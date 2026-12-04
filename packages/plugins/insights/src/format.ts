import type {Range} from './rpc.js'

export const RANGES: readonly {readonly value: Range; readonly label: string; readonly ms: number}[] = [
  {value: '15m', label: 'Last 15 minutes', ms: 15 * 60_000},
  {value: '1h', label: 'Last hour', ms: 60 * 60_000},
  {value: '24h', label: 'Last 24 hours', ms: 24 * 60 * 60_000},
  {value: '7d', label: 'Last 7 days', ms: 7 * 24 * 60 * 60_000},
]

export function rangeStart(range: Range, now = Date.now()): number {
  const found = RANGES.find((entry) => entry.value === range)
  return now - (found?.ms ?? 0)
}

export function rangeLabel(range: Range): string {
  return (RANGES.find((entry) => entry.value === range)?.label ?? '').toLowerCase()
}

const MILLISECONDS = new Intl.NumberFormat(undefined, {style: 'unit', unit: 'millisecond', unitDisplay: 'narrow'})
const SECONDS = new Intl.NumberFormat(undefined, {
  style: 'unit',
  unit: 'second',
  unitDisplay: 'narrow',
  maximumFractionDigits: 1,
})
const MINUTES = new Intl.NumberFormat(undefined, {
  style: 'unit',
  unit: 'minute',
  unitDisplay: 'narrow',
  maximumFractionDigits: 1,
})
const COUNT = new Intl.NumberFormat()

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return ''
  if (ms < 1_000) return MILLISECONDS.format(Math.round(ms))
  if (ms < 60_000) return SECONDS.format(ms / 1_000)
  return MINUTES.format(ms / 60_000)
}

export function formatCost(usd: number | null | undefined): string {
  if (usd === null || usd === undefined) return ''
  if (usd > 0 && usd < 0.0001) return '<$0.0001'
  return `$${usd.toFixed(usd > 0 && usd < 0.01 ? 4 : 2)}`
}

export function formatTokens(usage: {inputTokens?: number; outputTokens?: number} | null): string {
  if (usage === null || (usage.inputTokens === undefined && usage.outputTokens === undefined)) return ''
  return `${COUNT.format(usage.inputTokens ?? 0)} in · ${COUNT.format(usage.outputTokens ?? 0)} out`
}

export function formatCount(count: number): string {
  return COUNT.format(count)
}

const PLURAL = new Intl.PluralRules()

export function countLabel(count: number, one: string, other: string): string {
  return `${COUNT.format(count)} ${PLURAL.select(count) === 'one' ? one : other}`
}

export function shortId(id: string | null): string {
  if (id === null) return ''
  return id.length > 12 ? `${id.slice(0, 12)}…` : id
}

export function parseMessageJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

const MOMENT = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'})

export function formatMoment(ms: number | null): string {
  return ms === null ? '' : MOMENT.format(ms)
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

export function formatBucketSpan(range: Range, start: number, end: number): string {
  return `${formatBucket(range, start)}–${CLOCK.format(end)}`
}
