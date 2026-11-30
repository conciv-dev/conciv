import {readdirSync, readFileSync} from 'node:fs'
import {basename, join} from 'node:path'
import {TurnLogLineSchema, type RebaseRecord, type TurnLogLine, type TurnRecord} from '../turn-log.js'
import {summaryProblems} from './summary-check.js'

export type PinLog = {pin: string; turns: TurnRecord[]; rebases: RebaseRecord[]}
export type RunLog = {runId: string; pins: PinLog[]}
export type LogRead = {ok: true; log: RunLog} | {ok: false; errors: string[]}

type LogFile = {pin: string; variantId: string; path: string}

const JSONL = '.jsonl'

function logFiles(runDir: string): LogFile[] {
  return readdirSync(runDir, {withFileTypes: true})
    .filter((entry) => entry.isDirectory())
    .flatMap((dir) =>
      readdirSync(join(runDir, dir.name))
        .filter((name) => name.endsWith(JSONL))
        .map((name) => ({pin: dir.name, variantId: name.slice(0, -JSONL.length), path: join(runDir, dir.name, name)})),
    )
    .toSorted((a, b) => a.path.localeCompare(b.path))
}

function parseLine(text: string, where: string): {line?: TurnLogLine; error?: string} {
  try {
    const value: unknown = JSON.parse(text)
    const parsed = TurnLogLineSchema.safeParse(value)
    if (parsed.success) return {line: parsed.data}
    return {
      error: `${where}: ${parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')}`,
    }
  } catch {
    return {error: `${where}: not JSON`}
  }
}

function recordProblems(line: TurnLogLine, file: LogFile, runId: string, where: string): string[] {
  return [
    ...(line.pin === file.pin ? [] : [`${where}: pin ${line.pin} is not the directory ${file.pin}`]),
    ...(line.variantId === file.variantId
      ? []
      : [`${where}: variantId ${line.variantId} is not the file ${file.variantId}`]),
    ...(line.runId === runId ? [] : [`${where}: runId ${line.runId} is not the run directory ${runId}`]),
    ...(line.kind === 'turn' ? summaryProblems(line).map((problem) => `${where}: ${problem}`) : []),
  ]
}

function readFileLines(file: LogFile, runId: string): {lines: TurnLogLine[]; errors: string[]} {
  const rows = readFileSync(file.path, 'utf8').split('\n')
  const lines: TurnLogLine[] = []
  const errors: string[] = []
  rows.forEach((row, index) => {
    if (row.trim() === '') return
    const where = `${file.pin}/${file.variantId}.jsonl:${index + 1}`
    const parsed = parseLine(row, where)
    if (parsed.line === undefined) {
      errors.push(parsed.error ?? `${where}: unreadable`)
      return
    }
    const problems = recordProblems(parsed.line, file, runId, where)
    errors.push(...problems)
    if (problems.length === 0) lines.push(parsed.line)
  })
  return {lines, errors}
}

function duplicateErrors(turns: readonly TurnRecord[]): string[] {
  const seen = new Set<string>()
  return turns.flatMap((turn) => {
    const key = `${turn.pin}/${turn.variantId}/turn ${turn.turnIndex}`
    const repeated = seen.has(key)
    seen.add(key)
    return repeated ? [`${key} is recorded twice`] : []
  })
}

function groupByPin(files: readonly LogFile[], lines: readonly TurnLogLine[]): PinLog[] {
  return [...new Set(files.map((file) => file.pin))].map((pin) => ({
    pin,
    turns: lines.filter((line): line is TurnRecord => line.kind === 'turn' && line.pin === pin),
    rebases: lines.filter((line): line is RebaseRecord => line.kind === 'rebase' && line.pin === pin),
  }))
}

export function readRunLog(runDir: string): LogRead {
  const runId = basename(runDir)
  const files = logFiles(runDir)
  if (files.length === 0) return {ok: false, errors: [`no <pin>/<variantId>.jsonl log under ${runDir}`]}
  const read = files.map((file) => readFileLines(file, runId))
  const lines = read.flatMap((entry) => entry.lines)
  const turns = lines.filter((line): line is TurnRecord => line.kind === 'turn')
  const errors = [...read.flatMap((entry) => entry.errors), ...duplicateErrors(turns)]
  if (errors.length > 0) return {ok: false, errors}
  return {ok: true, log: {runId, pins: groupByPin(files, lines)}}
}
