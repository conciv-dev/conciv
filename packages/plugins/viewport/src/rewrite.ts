const SIZE_FEATURE = /\b(?:width|height|aspect-ratio|orientation)\b/
const CONDITION_KEYWORDS = ['and', 'or', 'not', 'only']

export function sizeish(text: string): boolean {
  return SIZE_FEATURE.test(text)
}

export function asProbeQuery(query: string): string {
  return query.replace(/device-(width|height|aspect-ratio)/g, '$1')
}

export function rewriteQuery(text: string, matches: (leaf: string) => boolean): string {
  return pieces(text)
    .map((piece) => (piece.group ? rewriteGroup(piece.text, matches) : piece.text))
    .join('')
}

export function rewriteUnits(value: string): string {
  return outsideLiterals(value, (text) =>
    eachUnit(text, (amount, axis) => `calc(${amount} * var(--conciv-${axis}, 1${axis}))`),
  )
}

export function literalUnits(value: string, size: {width: number; height: number}): string {
  return outsideLiterals(value, (text) =>
    eachUnit(text, (amount, axis) => `${trim((amount * basis(axis, size)) / 100)}px`),
  )
}

export function rewriteSizes(
  text: string,
  matches: (leaf: string) => boolean,
  size: {width: number; height: number},
): string {
  return splitTop(text, ',')
    .map((entry) => rewriteEntry(entry.trim(), matches, size))
    .join(', ')
}

function rewriteEntry(entry: string, matches: (leaf: string) => boolean, size: {width: number; height: number}) {
  const tokens = splitTop(entry, ' ').filter((token) => token.length > 0)
  const taken = conditionLength(tokens)
  const length = literalUnits(tokens.slice(taken).join(' '), size)
  if (taken === 0) return length
  return `${rewriteQuery(tokens.slice(0, taken).join(' '), matches)} ${length}`
}

function conditionLength(tokens: string[]) {
  let taken = 0
  while (taken < tokens.length - 1) {
    const token = tokens[taken] ?? ''
    if (!token.startsWith('(') && !CONDITION_KEYWORDS.includes(token.toLowerCase())) break
    taken += 1
  }
  return taken
}

function rewriteGroup(group: string, matches: (leaf: string) => boolean) {
  if (!group.endsWith(')')) return group
  const inner = group.slice(1, -1)
  if (inner.includes('(') || /\b(?:and|or|not)\b/.test(inner)) return `(${rewriteQuery(inner, matches)})`
  if (!sizeish(inner)) return group
  return matches(group) ? '(width >= 0px)' : '(width < 0px)'
}

function pieces(text: string) {
  const out: {text: string; group: boolean}[] = []
  let plain = ''
  let at = 0
  while (at < text.length) {
    if (text[at] !== '(') {
      plain += text[at]
      at += 1
      continue
    }
    if (plain.length > 0) {
      out.push({text: plain, group: false})
      plain = ''
    }
    const end = groupEnd(text, at)
    out.push({text: text.slice(at, end), group: true})
    at = end
  }
  if (plain.length > 0) out.push({text: plain, group: false})
  return out
}

function groupEnd(text: string, start: number) {
  let depth = 0
  let at = start
  while (at < text.length) {
    if (text[at] === '(') depth += 1
    if (text[at] === ')') {
      depth -= 1
      if (depth === 0) return at + 1
    }
    at += 1
  }
  return text.length
}

function splitTop(text: string, separator: string) {
  const out: string[] = []
  let depth = 0
  let current = ''
  for (const char of text) {
    if (char === '(') depth += 1
    if (char === ')') depth -= 1
    if (depth === 0 && char === separator) {
      out.push(current)
      current = ''
      continue
    }
    current += char
  }
  out.push(current)
  return out
}

function outsideLiterals(value: string, replace: (text: string) => string) {
  return value
    .split(/(url\([^)]*\)|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/)
    .map((piece, index) => (index % 2 === 0 ? replace(piece) : piece))
    .join('')
}

function eachUnit(text: string, to: (amount: number, axis: string) => string) {
  return text.replace(
    /(?<![\w.-])(-?(?:\d+\.?\d*|\.\d+))[sld]?v(min|max|w|h|i|b)\b/g,
    (_match, amount: string, unit: string) => to(Number(amount), readAxis(unit)),
  )
}

function readAxis(unit: string) {
  if (unit === 'w' || unit === 'i') return 'vw'
  if (unit === 'h' || unit === 'b') return 'vh'
  return unit === 'min' ? 'vmin' : 'vmax'
}

function basis(name: string, size: {width: number; height: number}) {
  if (name === 'vw') return size.width
  if (name === 'vh') return size.height
  return name === 'vmin' ? Math.min(size.width, size.height) : Math.max(size.width, size.height)
}

function trim(pixels: number) {
  return String(Math.round(pixels * 1000) / 1000)
}
