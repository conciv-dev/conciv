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

type NumberOptions = Intl.NumberFormatOptions & {readonly value: number}

export function durationOptions(ms: number): NumberOptions {
  if (ms < 1_000) return {value: Math.round(ms), style: 'unit', unit: 'millisecond', unitDisplay: 'narrow'}
  if (ms < 60_000)
    return {value: ms / 1_000, style: 'unit', unit: 'second', unitDisplay: 'narrow', maximumFractionDigits: 1}
  return {value: ms / 60_000, style: 'unit', unit: 'minute', unitDisplay: 'narrow', maximumFractionDigits: 1}
}

export const COST_FLOOR = 0.0001

export function costOptions(usd: number): NumberOptions {
  const digits = usd > 0 && usd < 0.01 ? 4 : 2
  return {value: usd, style: 'currency', currency: 'USD', minimumFractionDigits: digits, maximumFractionDigits: digits}
}

function formatNumber({value, ...options}: NumberOptions): string {
  return new Intl.NumberFormat(undefined, options).format(value)
}

export function formatCost(usd: number): string {
  return usd > 0 && usd < COST_FLOOR ? `<${formatNumber(costOptions(COST_FLOOR))}` : formatNumber(costOptions(usd))
}

export function formatCount(count: number): string {
  return formatNumber({value: count})
}

const PLURAL = new Intl.PluralRules()

export function plural(count: number, one: string, other: string): string {
  return PLURAL.select(count) === 'one' ? one : other
}

export function countLabel(count: number, one: string, other: string): string {
  return `${formatCount(count)} ${plural(count, one, other)}`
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
