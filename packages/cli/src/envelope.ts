import {description, name, toggle} from '@bomb.sh/router'
import {isTTY, log} from '@clack/prompts'
import type {EvlogError} from 'evlog'
import pc from 'picocolors'
import {z} from 'zod'
import {readableFailure, readFailure} from './failure.js'

export type JsonOutcome<Data> = {report: 'json'; data: Data}

export type CliOutcome = JsonOutcome<unknown> | {report: 'none'; code: number}

export const envelopeFlag = toggle(
  name('json'),
  description('print errors as the JSON envelope in a terminal too (results and piped output always are)'),
)

export const viewFlag = toggle(
  name('json'),
  description('print results and errors as the JSON envelope in a terminal too, not a table (piped output always is)'),
)

const WhereFrameSchema = z.object({where: z.string(), position: z.number(), end: z.number().optional()})

function whereFrame(failure: EvlogError): string[] {
  const frame = WhereFrameSchema.safeParse(failure.internal)
  if (!frame.success) return []
  const {where, position, end = position} = frame.data
  const lineStart = where.lastIndexOf('\n', position - 1) + 1
  const found = where.indexOf('\n', position)
  const lineEnd = found === -1 ? where.length : found
  const marks = Math.max(1, Math.min(end, lineEnd) - position)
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
  const details = [...whereFrame(failure), ...failure.toString().split('\n').slice(failure.message.split('\n').length)]
  if (details.length > 0) log.message(details, {output: process.stderr, spacing: 0})
  return 1
}

export async function writeOutcome(pending: Promise<CliOutcome>): Promise<number> {
  const outcome = await pending
  if (outcome.report === 'none') return outcome.code
  process.stdout.write(`${JSON.stringify({ok: true, data: outcome.data})}\n`)
  return 0
}
