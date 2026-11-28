export * as TextMachine from './text-machine.js'

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, ' ')
    .trim()
}

export function dice(a: string, b: string): number {
  if (a === '' || b === '') return 0
  if (a === b) return 1
  const left = bigrams(a)
  const right = bigrams(b)
  if (left.length + right.length === 0) return 0
  const shared = left.filter((pair) => right.includes(pair)).length
  return (2 * shared) / (left.length + right.length)
}

function bigrams(text: string): string[] {
  return [...new Set([...text].slice(0, -1).map((char, index) => char + (text[index + 1] ?? '')))]
}

export function firstNonBlankLine(text: string): string {
  return (
    text
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line !== '') ?? ''
  )
}
