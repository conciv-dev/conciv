import {description, name, toggle} from '@bomb.sh/router'
import {isTTY, log} from '@clack/prompts'
import pc from 'picocolors'
import {isRejected, readableFailure, readFailure} from './failure.js'

export type JsonOutcome<Data> = {report: 'json'; data: Data; code?: number}

export type CliOutcome = JsonOutcome<unknown> | {report: 'none'; code: number}

export const envelopeFlag = toggle(
  name('json'),
  description('print errors as the JSON envelope in a terminal too (results and piped output always are)'),
)

export const viewFlag = toggle(
  name('json'),
  description('print results and errors as the JSON envelope in a terminal too, not a table (piped output always is)'),
)

function whereFrame(error: unknown): string[] {
  if (!isRejected(error)) return []
  const {
    where,
    rpc: {position, end},
  } = error.internal
  if (where === undefined || position === undefined) return []
  const lineStart = where.lastIndexOf('\n', position - 1) + 1
  const found = where.indexOf('\n', position)
  const lineEnd = found === -1 ? where.length : found
  const marks = Math.max(1, Math.min(end ?? position, lineEnd) - position)
  return [where.slice(lineStart, lineEnd), `${' '.repeat(position - lineStart)}${pc.red('^'.repeat(marks))}`]
}

export function readableOutput(json: boolean): boolean {
  return isTTY(process.stdout) && !json
}

export function writeFailure(error: unknown, readable: boolean): number {
  if (!readable) {
    process.stdout.write(`${JSON.stringify({ok: false, error: readFailure(error)})}\n`)
    return 1
  }
  const failure = readableFailure(error)
  log.error(failure.message, {output: process.stderr})
  const details = [...whereFrame(error), ...failure.toString().split('\n').slice(failure.message.split('\n').length)]
  if (details.length > 0) log.message(details, {output: process.stderr, spacing: 0})
  return 1
}

export async function writeOutcome(pending: Promise<CliOutcome>): Promise<number> {
  const outcome = await pending
  if (outcome.report === 'none') return outcome.code
  process.stdout.write(`${JSON.stringify({ok: true, data: outcome.data})}\n`)
  return outcome.code ?? 0
}
