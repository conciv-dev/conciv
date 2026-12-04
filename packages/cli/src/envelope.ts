import {description, name, toggle} from '@bomb.sh/router'
import {log} from '@clack/prompts'
import {readableFailure, readFailure} from './failure.js'

export type CliOutcome = {report: 'json'; data: unknown} | {report: 'none'; code: number}

export const envelopeFlag = toggle(
  name('json'),
  description('print errors as the JSON envelope in a terminal too (results and piped output always are)'),
)

export function writeFailure(error: unknown, readable: boolean): number {
  if (!readable) {
    process.stdout.write(`${JSON.stringify({ok: false, error: readFailure(error)})}\n`)
    return 1
  }
  const failure = readableFailure(error)
  log.error(failure.message, {output: process.stderr})
  const details = failure.toString().split('\n').slice(failure.message.split('\n').length)
  if (details.length > 0) log.message(details, {output: process.stderr, spacing: 0})
  return 1
}

export async function writeOutcome(pending: Promise<CliOutcome>): Promise<number> {
  const outcome = await pending
  if (outcome.report === 'none') return outcome.code
  process.stdout.write(`${JSON.stringify({ok: true, data: outcome.data})}\n`)
  return 0
}
