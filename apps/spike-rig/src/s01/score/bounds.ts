import type {Share} from './limits.js'

export type Bounds = {lower: number; upper: number}
export type Decision = 'pass' | 'fail' | 'UNDECIDED'

export function decide(bounds: Bounds, meets: (value: number) => boolean): Decision {
  if (meets(bounds.lower)) return 'pass'
  return meets(bounds.upper) ? 'UNDECIDED' : 'fail'
}

export function meetsShare(total: number, share: Share): (count: number) => boolean {
  return (count) => count * share.den >= total * share.num
}

export function meetsMean(total: number, minimum: number): (twiceSum: number) => boolean {
  return (twiceSum) => twiceSum >= 2 * minimum * total
}

export function exact(value: number): Bounds {
  return {lower: value, upper: value}
}

export function sumBounds(parts: readonly Bounds[]): Bounds {
  return {
    lower: parts.reduce((sum, part) => sum + part.lower, 0),
    upper: parts.reduce((sum, part) => sum + part.upper, 0),
  }
}
