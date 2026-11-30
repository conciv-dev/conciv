import {existsSync, readFileSync} from 'node:fs'
import {join} from 'node:path'
import {C_SCORE_MAX, C_SCORE_MIN, RATERS} from './limits.js'

export type Rater = (typeof RATERS)[number]
export type Rating = {score: number; pairs: string[]}
export type Sheet = Map<string, Rating>
export type SheetRead = {ok: true; sheets: Record<Rater, Sheet>} | {ok: false; reason: string}

const HEADER = 'itemId,rater,score,pairs'
const PAIR = /^(inert:)?(\d+)-(\d+)$/

function fidelityProblem(itemId: string, score: number, pairs: readonly string[]): string | undefined {
  const inRange = Number.isInteger(score) && score >= C_SCORE_MIN && score <= C_SCORE_MAX
  return inRange && pairs.length === 0 ? undefined : `${itemId} needs an integer score from 1 to 5 and no pairs`
}

function contradictionProblem(itemId: string, score: number, pairs: readonly string[]): string | undefined {
  if (!Number.isInteger(score) || score < 0) return `${itemId} needs an integer score of 0 or more`
  const entries = pairs.map((pair) => PAIR.exec(pair))
  if (entries.some((entry) => entry === null || Number(entry[2]) >= Number(entry[3]))) {
    return `${itemId} has a pair that is not line-line with the smaller number first`
  }
  const counted = entries.filter((entry) => entry?.[1] === undefined).length
  return counted === score ? undefined : `${itemId} score differs from its number of non-inert pairs`
}

function ratingProblem(itemId: string, score: number, pairs: readonly string[]): string | undefined {
  if (itemId.startsWith('c-')) return fidelityProblem(itemId, score, pairs)
  return itemId.startsWith('e-') ? contradictionProblem(itemId, score, pairs) : `${itemId} is neither a c nor an e item`
}

function parseSheet(rater: Rater, text: string): {sheet: Sheet; problems: string[]} {
  const rows = text.split('\n').filter((row) => row.trim() !== '')
  const sheet: Sheet = new Map()
  const problems: string[] = []
  if (rows[0]?.trim() !== HEADER) problems.push(`${rater}: the header row is not ${HEADER}`)
  for (const row of rows.slice(1)) {
    const [itemId = '', who = '', scoreText = '', pairText = ''] = row.trim().split(',')
    const pairs = pairText === '' ? [] : pairText.split(';')
    const score = scoreText === '' ? Number.NaN : Number(scoreText)
    const problem =
      who === rater ? ratingProblem(itemId, score, pairs) : `${itemId} is rated by ${who} on the ${rater} sheet`
    if (problem !== undefined) problems.push(`${rater}: ${problem}`)
    else if (sheet.has(itemId)) problems.push(`${rater}: ${itemId} is rated twice`)
    else sheet.set(itemId, {score, pairs})
  }
  return {sheet, problems}
}

export function readSheets(dir: string | undefined, expected: readonly string[]): SheetRead {
  if (dir === undefined) return {ok: false, reason: 'no sheets directory given'}
  const missing = RATERS.filter((rater) => !existsSync(join(dir, `${rater}.csv`)))
  if (missing.length > 0) return {ok: false, reason: `missing sheet ${missing.join(', ')}`}
  const parsed = RATERS.map((rater) => ({rater, ...parseSheet(rater, readFileSync(join(dir, `${rater}.csv`), 'utf8'))}))
  const problems = parsed.flatMap((entry) => [
    ...entry.problems,
    ...expected.filter((itemId) => !entry.sheet.has(itemId)).map((itemId) => `${entry.rater}: ${itemId} has no row`),
    ...[...entry.sheet.keys()]
      .filter((itemId) => !expected.includes(itemId))
      .map((itemId) => `${entry.rater}: ${itemId} is not in the packet`),
  ])
  if (problems.length > 0) return {ok: false, reason: problems.slice(0, 5).join('; ')}
  const [first, second] = parsed
  return {ok: true, sheets: {R1: first?.sheet ?? new Map(), R2: second?.sheet ?? new Map()}}
}
