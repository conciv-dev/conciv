import {C_SCORE_MAX, C_SCORE_MIN} from './limits.js'

export type Pair = {first: number; second: number}

export function quadraticKappa(pairs: readonly Pair[]): number {
  if (pairs.length === 0) return 1
  const size = C_SCORE_MAX - C_SCORE_MIN + 1
  const span = (size - 1) ** 2
  const firstCounts = Array.from({length: size}, () => 0)
  const secondCounts = Array.from({length: size}, () => 0)
  let observed = 0
  for (const pair of pairs) {
    const i = pair.first - C_SCORE_MIN
    const j = pair.second - C_SCORE_MIN
    firstCounts[i] = (firstCounts[i] ?? 0) + 1
    secondCounts[j] = (secondCounts[j] ?? 0) + 1
    observed += (i - j) ** 2 / span
  }
  let expected = 0
  for (let i = 0; i < size; i++) {
    for (let j = 0; j < size; j++) {
      expected += (((firstCounts[i] ?? 0) * (secondCounts[j] ?? 0)) / pairs.length) * ((i - j) ** 2 / span)
    }
  }
  if (expected === 0) return observed === 0 ? 1 : 0
  return 1 - observed / expected
}

export function shareWithin(pairs: readonly Pair[], distance: number): number {
  return pairs.length === 0
    ? 1
    : pairs.filter((pair) => Math.abs(pair.first - pair.second) <= distance).length / pairs.length
}
