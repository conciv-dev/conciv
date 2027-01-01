const ZERO = 0

const HALVES = 2

const BOTH_TAILS = 2

const EVEN_ODDS = 0.5

const CERTAIN = 1

export type SignedRank = {
  readonly pairs: number
  readonly compared: number
  readonly ties: number
  readonly positives: number
  readonly negatives: number
  readonly positiveRanks: number
  readonly negativeRanks: number
  readonly statistic: number
  readonly p: number
}

const midRanks = (sizes: readonly number[]): ReadonlyMap<number, number> => {
  const ascending = [...sizes].toSorted((one, other) => one - other)
  const ranks = new Map<number, number>()
  let beneath = ZERO
  for (const size of new Set(ascending)) {
    const shared = ascending.filter((other) => other === size).length
    ranks.set(size, beneath + (shared + CERTAIN) / HALVES)
    beneath += shared
  }
  return ranks
}

const atMostByChance = (input: {readonly weights: readonly number[]; readonly atMost: number}): number => {
  let reach = new Map<number, number>([[ZERO, CERTAIN]])
  for (const weight of input.weights) {
    const next = new Map<number, number>()
    for (const [sum, share] of reach) {
      next.set(sum, (next.get(sum) ?? ZERO) + share * EVEN_ODDS)
      next.set(sum + weight, (next.get(sum + weight) ?? ZERO) + share * EVEN_ODDS)
    }
    reach = next
  }
  let tail = ZERO
  for (const [sum, share] of reach) if (sum <= input.atMost) tail += share
  return tail
}

export const signedRank = (differences: readonly number[]): SignedRank => {
  const compared = differences.filter((one) => one !== ZERO)
  const ranks = midRanks(compared.map((one) => Math.abs(one)))
  const weighed = compared.map((one) => {
    const rank = ranks.get(Math.abs(one))
    return {sign: Math.sign(one), weight: (rank ?? ZERO) * HALVES}
  })
  const positiveRanks = weighed.filter((one) => one.sign > ZERO).reduce((sum, one) => sum + one.weight, ZERO)
  const negativeRanks = weighed.filter((one) => one.sign < ZERO).reduce((sum, one) => sum + one.weight, ZERO)
  const smaller = Math.min(positiveRanks, negativeRanks)
  const tail = atMostByChance({weights: weighed.map((one) => one.weight), atMost: smaller})
  return {
    pairs: differences.length,
    compared: compared.length,
    ties: differences.length - compared.length,
    positives: weighed.filter((one) => one.sign > ZERO).length,
    negatives: weighed.filter((one) => one.sign < ZERO).length,
    positiveRanks: positiveRanks / HALVES,
    negativeRanks: negativeRanks / HALVES,
    statistic: smaller / HALVES,
    p: compared.length === ZERO ? CERTAIN : Math.min(CERTAIN, BOTH_TAILS * tail),
  }
}

export const signedRankFromSignsAlone = (input: {
  readonly better: number
  readonly worse: number
  readonly ties: number
}) =>
  signedRank([
    ...Array.from({length: input.better}, (_, at) => at + CERTAIN),
    ...Array.from({length: input.worse}, (_, at) => -(at + CERTAIN + input.better)),
    ...Array.from({length: input.ties}, () => ZERO),
  ])
