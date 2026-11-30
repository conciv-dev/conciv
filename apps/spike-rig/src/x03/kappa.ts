export type KappaResult = {kappa: number | null; observed: number; expected: number; items: number}

export function cohenKappa(first: readonly number[], second: readonly number[]): KappaResult {
  if (first.length !== second.length) throw new Error('the two raters scored different numbers of items')
  const items = first.length
  if (items === 0) return {kappa: null, observed: 0, expected: 0, items}
  const categories = [...new Set([...first, ...second])]
  const agreed = first.filter((score, index) => score === second[index]).length
  const observed = agreed / items
  const expected = categories.reduce(
    (sum, category) =>
      sum +
      (first.filter((score) => score === category).length * second.filter((score) => score === category).length) /
        (items * items),
    0,
  )
  return {kappa: expected === 1 ? null : (observed - expected) / (1 - expected), observed, expected, items}
}
