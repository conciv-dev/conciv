import {description, name, toggle} from '@bomb.sh/router'
import {log} from '@clack/prompts'
import type {EvlogError} from 'evlog'
import pc from 'picocolors'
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
  const details = detailLines(failure)
  if (details.length > 0) log.message(details, {output: process.stderr, spacing: 0})
  return 1
}

function detailLines(failure: EvlogError): string[] {
  return [
    detailLine(pc.dim('Code'), failure.code),
    detailLine(pc.yellow('Why'), failure.why),
    detailLine(pc.cyan('Fix'), failure.fix),
    detailLine(pc.dim('More info'), failure.link),
    detailLine(pc.dim('Caused by'), causeMessage(failure)),
  ].flat()
}

function detailLine(label: string, value: string | undefined): string[] {
  if (value === undefined || value === '') return []
  return [`${label}: ${value}`]
}

function causeMessage(failure: EvlogError): string | undefined {
  if (!(failure.cause instanceof Error) || failure.cause.message === failure.message) return undefined
  return failure.cause.message
}

export async function writeOutcome(pending: Promise<CliOutcome>): Promise<number> {
  const outcome = await pending
  if (outcome.report === 'none') return outcome.code
  process.stdout.write(`${JSON.stringify({ok: true, data: outcome.data})}\n`)
  return 0
}
