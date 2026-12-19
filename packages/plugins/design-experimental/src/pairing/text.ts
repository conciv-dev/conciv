const NOT_WORD = /[^a-z0-9]+/g

const BIGRAM = 2

export const normaliseText = (text: string): string => text.toLowerCase().replace(NOT_WORD, ' ').trim()

export const readBigrams = (text: string): ReadonlySet<string> => {
  const grams = new Set<string>()
  for (let at = 0; at + BIGRAM <= text.length; at += 1) grams.add(text.slice(at, at + BIGRAM))
  return grams
}

export const measureDice = (left: ReadonlySet<string>, right: ReadonlySet<string>): number => {
  if (left.size === 0 || right.size === 0) return 0
  let shared = 0
  for (const gram of left) if (right.has(gram)) shared += 1
  return (BIGRAM * shared) / (left.size + right.size)
}
