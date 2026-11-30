import {OVERLAY_SOURCE_MAX_BRACKETS, OVERLAY_SOURCE_MAX_DEPTH, type CompileError} from './compile-types.js'

type Previous =
  | 'none'
  | 'word'
  | 'quoted'
  | 'template'
  | 'number'
  | 'open'
  | 'close'
  | 'comma'
  | 'colon'
  | 'equals'
  | 'semicolon'

type GuardState = {
  stack: string[]
  brackets: number
  equals: number
  previous: Previous
  colons: number
  counts: Record<string, number>
}

const KNOWN_WORDS = [
  'import',
  'type',
  'from',
  'export',
  'default',
  'const',
  'let',
  'var',
  'overlay',
  'Overlay',
  'true',
  'false',
]
const IMPORT_CLAUSE = /import\s+(?:type\s+)?\{[\w$\s,]*\}\s*from\b/y
const LIMITED_WORDS = ['import', 'type', 'from', 'export', 'default', 'const', 'let', 'var']
const MAX_LIMITED_WORD = 4
const MAX_DEPTH_ZERO_COLONS = 4
const JSON_NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y
const DECLARATION_WORDS = ['export', 'const', 'let', 'var']
const STATEMENT_STARTS: Previous[] = ['none', 'semicolon', 'quoted', 'close']
const VALUE_POSITIONS: Previous[] = ['none', 'open', 'comma', 'colon', 'equals']
const WORD_CHAR = /[\w$\u0080-\uffff]/
const SPACE = /\s/
const CLOSERS: Record<string, string> = {'(': ')', '[': ']', '{': '}'}
const UNTERMINATED = -1
const SUBSTITUTION = -2
const LINE_TERMINATORS = ['\n', '\r', ' ', ' ']

export function locateOffset(source: string, offset: number): string {
  let line = 1
  let lineStart = 0
  for (let index = source.indexOf('\n'); index !== -1 && index < offset; index = source.indexOf('\n', index + 1)) {
    line += 1
    lineStart = index + 1
  }
  return `line ${line}, column ${offset - lineStart + 1}`
}

function fault(
  source: string,
  offset: number,
  message: string,
  code: CompileError['code'] = 'not-literal',
): CompileError {
  return {path: 'program', message: `${message} at ${locateOffset(source, offset)}`, code}
}

function escapeWidth(source: string, index: number): number {
  return source.startsWith('\r\n', index + 1) ? 3 : 2
}

function skipQuoted(source: string, start: number): number {
  const quote = source.charAt(start)
  let index = start + 1
  while (index < source.length) {
    const char = source.charAt(index)
    if (char === quote) return index + 1
    if (char === '\n' || char === '\r') return UNTERMINATED
    index += char === '\\' ? escapeWidth(source, index) : 1
  }
  return UNTERMINATED
}

function skipTemplate(source: string, start: number): number {
  let index = start + 1
  while (index < source.length) {
    const char = source.charAt(index)
    if (char === '`') return index + 1
    if (char === '$' && source.charAt(index + 1) === '{') return SUBSTITUTION
    index += char === '\\' ? escapeWidth(source, index) : 1
  }
  return UNTERMINATED
}

function skipLineComment(source: string, start: number): number {
  let index = start + 2
  while (index < source.length && !LINE_TERMINATORS.includes(source.charAt(index))) index += 1
  return index
}

function skipBlockComment(source: string, start: number): number {
  const end = source.indexOf('*/', start + 2)
  return end === -1 ? UNTERMINATED : end + 2
}

function readQuoted(source: string, index: number, state: GuardState): number | CompileError {
  const next = skipQuoted(source, index)
  if (next === UNTERMINATED) return fault(source, index, 'unterminated string literal')
  state.previous = 'quoted'
  return next
}

function readTemplate(source: string, index: number, state: GuardState): number | CompileError {
  const next = skipTemplate(source, index)
  if (next === SUBSTITUTION) return fault(source, index, 'template literals may not contain substitutions')
  if (next === UNTERMINATED) return fault(source, index, 'unterminated template literal')
  if (!VALUE_POSITIONS.includes(state.previous)) return fault(source, index, 'a template literal must be a value')
  state.previous = 'template'
  return next
}

function readSlash(source: string, index: number): number | CompileError {
  const second = source.charAt(index + 1)
  if (second === '/') return skipLineComment(source, index)
  const next = second === '*' ? skipBlockComment(source, index) : UNTERMINATED
  return next === UNTERMINATED ? fault(source, index, 'a slash is only allowed in a closed comment') : next
}

function readHash(source: string, index: number): number | CompileError {
  if (index === 0 && source.charAt(1) === '!') return skipLineComment(source, index)
  return fault(source, index, 'unexpected #')
}

function openBracket(source: string, index: number, char: string, state: GuardState): number | CompileError {
  if (state.stack.length >= OVERLAY_SOURCE_MAX_DEPTH) {
    return fault(source, index, `brackets nest deeper than ${OVERLAY_SOURCE_MAX_DEPTH} levels`, 'size')
  }
  state.brackets += 1
  if (state.brackets > OVERLAY_SOURCE_MAX_BRACKETS) {
    return fault(source, index, `the source has more than ${OVERLAY_SOURCE_MAX_BRACKETS} brackets`, 'size')
  }
  state.stack.push(CLOSERS[char] ?? '')
  state.previous = 'open'
  return index + 1
}

function readBracket(source: string, index: number, char: string, state: GuardState): number | CompileError {
  if (char in CLOSERS) return openBracket(source, index, char, state)
  if (state.stack.pop() !== char) return fault(source, index, `unbalanced ${char}`)
  state.previous = 'close'
  return index + 1
}

function readEquals(source: string, index: number, state: GuardState): number | CompileError {
  state.equals += 1
  if (state.equals > 1) return fault(source, index, 'only one = is allowed in a declaration')
  state.previous = 'equals'
  return index + 1
}

function readPunctuation(source: string, index: number, char: string, state: GuardState): number | CompileError {
  const depthZero = state.stack.length === 0
  if (char === ',' && depthZero) return fault(source, index, 'a comma may only appear inside brackets')
  if (char === ':' && depthZero) {
    state.colons += 1
    if (state.colons > MAX_DEPTH_ZERO_COLONS) return fault(source, index, 'too many colons outside brackets')
  }
  if (char === ',') state.previous = 'comma'
  if (char === ':') state.previous = 'colon'
  if (char === ';') state.previous = 'semicolon'
  return index + 1
}

function wordEnd(source: string, start: number): number {
  let index = start
  while (index < source.length && /[\w$\u0080-￿]/.test(source.charAt(index)) && !/\s/.test(source.charAt(index))) {
    index += 1
  }
  return index
}

function isKeyWord(source: string, end: number): boolean {
  let index = end
  while (index < source.length && SPACE.test(source.charAt(index))) index += 1
  return source.charAt(index) === ':'
}

function readImportClause(source: string, index: number, state: GuardState): number | undefined {
  if (!STATEMENT_STARTS.includes(state.previous)) return undefined
  IMPORT_CLAUSE.lastIndex = index
  const match = IMPORT_CLAUSE.exec(source)
  if (!match) return undefined
  state.previous = 'word'
  return index + match[0].length
}

function countLimitedWord(source: string, index: number, word: string, state: GuardState): CompileError | undefined {
  if (!LIMITED_WORDS.includes(word)) return undefined
  const count = (state.counts[word] ?? 0) + 1
  state.counts[word] = count
  return count > MAX_LIMITED_WORD ? fault(source, index, `${word} appears too often`) : undefined
}

function checkKnownWord(source: string, index: number, word: string, state: GuardState): CompileError | undefined {
  if (!KNOWN_WORDS.includes(word)) return fault(source, index, `identifier ${word} is not a literal`)
  if (DECLARATION_WORDS.includes(word)) state.equals = 0
  return countLimitedWord(source, index, word, state)
}

function checkKey(source: string, index: number, word: string, state: GuardState): CompileError | undefined {
  return state.previous === 'colon' ? fault(source, index, `${word}: may not follow a colon`) : undefined
}

function readWord(source: string, index: number, state: GuardState): number | CompileError {
  const end = wordEnd(source, index)
  const word = source.slice(index, end)
  const isKey = isKeyWord(source, end)
  const problem = isKey ? checkKey(source, index, word, state) : checkKnownWord(source, index, word, state)
  if (problem) return problem
  const clauseEnd = word === 'import' && !isKey ? readImportClause(source, index, state) : undefined
  if (clauseEnd !== undefined) return clauseEnd
  state.previous = 'word'
  return end
}

function readNumber(source: string, index: number, state: GuardState): number | CompileError {
  const signed = source.charAt(index) === '-'
  JSON_NUMBER.lastIndex = index
  const match = JSON_NUMBER.exec(source)
  const end = index + (match?.[0].length ?? 0)
  const bad = match === null || WORD_CHAR.test(source.charAt(end)) || source.charAt(end) === '.'
  if (bad || (signed && !VALUE_POSITIONS.includes(state.previous)))
    return fault(source, index, 'unsupported number or operator')
  state.previous = 'number'
  return end
}

function readOther(source: string, index: number, char: string, state: GuardState): number | CompileError {
  if (char === '.') return fault(source, index, 'spread and member access are not literals')
  if (/[\w$\u0080-￿]/.test(char) && !/\d/.test(char)) return readWord(source, index, state)
  if (/[\d-]/.test(char)) return readNumber(source, index, state)
  return fault(source, index, `unsupported character ${char}`)
}

function readLiteralToken(
  source: string,
  index: number,
  char: string,
  state: GuardState,
): number | CompileError | undefined {
  if (char === '"' || char === "'") return readQuoted(source, index, state)
  if (char === '`') return readTemplate(source, index, state)
  if (char === '/') return readSlash(source, index)
  return char === '#' ? readHash(source, index) : undefined
}

function readToken(source: string, index: number, state: GuardState): number | CompileError {
  const char = source.charAt(index)
  if (SPACE.test(char)) return index + 1
  const literal = readLiteralToken(source, index, char, state)
  if (literal !== undefined) return literal
  if ('([{)]}'.includes(char)) return readBracket(source, index, char, state)
  if (char === '=') return readEquals(source, index, state)
  if (',:;'.includes(char)) return readPunctuation(source, index, char, state)
  return readOther(source, index, char, state)
}

export function guardSource(source: string): CompileError | undefined {
  const state: GuardState = {stack: [], brackets: 0, equals: 0, previous: 'none', colons: 0, counts: {}}
  let index = 0
  while (index < source.length) {
    const next = readToken(source, index, state)
    if (typeof next !== 'number') return next
    index = next
  }
  return undefined
}
