import type {Percentiles} from './model.js'

function sorted(values: readonly number[]): number[] {
  return values.toSorted((left, right) => left - right)
}

export function percentile(values: readonly number[], fraction: number): number | null {
  if (values.length === 0) return null
  const ordered = sorted(values)
  const rank = Math.max(1, Math.ceil(fraction * ordered.length))
  return ordered[rank - 1] ?? null
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null
  const ordered = sorted(values)
  const middle = Math.floor(ordered.length / 2)
  const upper = ordered[middle] ?? 0
  if (ordered.length % 2 === 1) return upper
  return ((ordered[middle - 1] ?? upper) + upper) / 2
}

export function summarise(values: readonly number[]): Percentiles {
  return {n: values.length, p50: median(values), p95: percentile(values, 0.95)}
}

export function round(value: number, places: number): number {
  const scale = 10 ** places
  return Math.round(value * scale) / scale
}
