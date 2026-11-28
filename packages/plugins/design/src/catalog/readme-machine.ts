export * as ReadmeMachine from './readme-machine.js'

const README_MARKS = ['#', '-', '*', '|']
const SENTENCE_END = '. '
const ASIDE_OPEN = '('
const ASIDE_CLOSE = ')'
const CODE_MARK = '`'

export function readmeLine(readmes: readonly string[], names: readonly string[]): string | null {
  const line = readmes
    .flatMap((readme) => readme.split('\n'))
    .map((candidate) => candidate.trim())
    .find((candidate) => README_MARKS.some((mark) => candidate.startsWith(mark)) && namedFirst(candidate, names))
  if (line === undefined) return null
  const marked = plain(trimMarks(line))
  const end = marked.indexOf(SENTENCE_END)
  return end === -1 ? marked : marked.slice(0, end + 1)
}

function namedFirst(line: string, names: readonly string[]): boolean {
  const [first = ''] = [...line]
    .map((char) => (wordChar(char) ? char : ' '))
    .join('')
    .split(' ')
    .filter(Boolean)
  return names.includes(first)
}

function wordChar(char: string): boolean {
  return char.toLowerCase() !== char.toUpperCase() || (char >= '0' && char <= '9') || char === '_' || char === '$'
}

function plain(line: string): string {
  const kept = [...line].reduce<{readonly depth: number; readonly chars: readonly string[]}>(
    (state, char) => {
      if (char === ASIDE_OPEN) return {...state, depth: state.depth + 1}
      if (char === ASIDE_CLOSE) return {...state, depth: Math.max(0, state.depth - 1)}
      if (state.depth === 0 && char !== CODE_MARK) return {...state, chars: [...state.chars, char]}
      return state
    },
    {depth: 0, chars: []},
  )
  return kept.chars
    .join('')
    .split(' ')
    .filter(Boolean)
    .join(' ')
    .replaceAll(' ,', ',')
    .replaceAll(' .', '.')
    .replaceAll(' ;', ';')
}

function trimMarks(line: string): string {
  const chars = [...line]
  const start = chars.findIndex((char) => !README_MARKS.includes(char) && char.trim() !== '')
  const end = chars.findLastIndex((char) => !README_MARKS.includes(char) && char.trim() !== '')
  return start === -1 ? '' : chars.slice(start, end + 1).join('')
}
