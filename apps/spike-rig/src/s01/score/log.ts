import {existsSync, readdirSync, readFileSync} from 'node:fs'
import {basename, join, normalize, sep} from 'node:path'
import type {TurnRecord} from '../turn-log.js'
import {ScoredLineSchema, type ScoredLine, type ScoredRebase} from './records.js'
import {summaryProblems} from './summary-check.js'

export type PinLog = {pin: string; turns: TurnRecord[]; rebases: ScoredRebase[]}
export type RunLog = {runId: string; pins: PinLog[]}
export type LogRead = {ok: true; log: RunLog} | {ok: false; errors: string[]}

type LogFile = {pin: string; variantId: string; path: string}

const JSONL = '.jsonl'
const STARTING_SPEC = join('turn-00', 'variant.napl')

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

function parseLine(text: string, where: string): {line?: ScoredLine; error?: string} {
  try {
    const value: unknown = JSON.parse(text)
    const parsed = ScoredLineSchema.safeParse(value)
    if (parsed.success) return {line: parsed.data}
    return {
      error: `${where}: ${parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')}`,
    }
  } catch {
    return {error: `${where}: not JSON`}
  }
}

const RESERVED = 'score'

function captureProblems(line: ScoredLine, where: string): string[] {
  if (line.kind !== 'rebase') return []
  const prefix = `${join('captures', line.siteKey)}${sep}`
  const clean = basename(line.siteKey) === line.siteKey && line.siteKey !== '..'
  return clean && normalize(line.capturePath).startsWith(prefix)
    ? []
    : [`${where}: capturePath ${line.capturePath} is not under captures/${line.siteKey}/`]
}

function reservedErrors(file: LogFile): string[] {
  return file.pin === RESERVED || file.variantId === RESERVED
    ? [`${file.pin}/${file.variantId}.jsonl: a pin or Variant named ${RESERVED} is refused`]
    : []
}

function recordProblems(line: ScoredLine, file: LogFile, runId: string, where: string): string[] {
  return [
    ...(line.pin === file.pin ? [] : [`${where}: pin ${line.pin} is not the directory ${file.pin}`]),
    ...(line.variantId === file.variantId
      ? []
      : [`${where}: variantId ${line.variantId} is not the file ${file.variantId}`]),
    ...(line.runId === runId ? [] : [`${where}: runId ${line.runId} is not the run directory ${runId}`]),
    ...captureProblems(line, where),
    ...(line.kind === 'turn' ? summaryProblems(line).map((problem) => `${where}: ${problem}`) : []),
  ]
}

function readText(file: LogFile): {text?: string; error?: string} {
  try {
    return {text: readFileSync(file.path, 'utf8')}
  } catch {
    return {error: `${file.pin}/${file.variantId}.jsonl: cannot be read`}
  }
}

function startingSpecErrors(runDir: string, file: LogFile): string[] {
  return existsSync(join(runDir, file.pin, file.variantId, STARTING_SPEC))
    ? []
    : [`${file.pin}/${file.variantId}/${STARTING_SPEC} is missing`]
}

function readFileLines(file: LogFile, runId: string): {lines: ScoredLine[]; errors: string[]} {
  const read = readText(file)
  if (read.text === undefined) return {lines: [], errors: [read.error ?? `${file.path}: cannot be read`]}
  const rows = read.text.split('\n')
  const lines: ScoredLine[] = []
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

function recordKey(line: ScoredLine): string {
  const slot = `${line.pin}/${line.variantId}`
  return line.kind === 'turn' ? `${slot}/turn ${line.turnIndex}` : `${slot}/rebase ${line.siteKey}`
}

function duplicateErrors(lines: readonly ScoredLine[]): string[] {
  const seen = new Set<string>()
  return lines.flatMap((line) => {
    const key = recordKey(line)
    const repeated = seen.has(key)
    seen.add(key)
    return repeated ? [`${key} is recorded twice`] : []
  })
}

function byKey(a: ScoredLine, b: ScoredLine): number {
  return recordKey(a).localeCompare(recordKey(b), 'en', {numeric: true})
}

function groupByPin(files: readonly LogFile[], lines: readonly ScoredLine[]): PinLog[] {
  const ordered = lines.toSorted(byKey)
  return [...new Set(files.map((file) => file.pin))].map((pin) => ({
    pin,
    turns: ordered.filter((line): line is TurnRecord => line.kind === 'turn' && line.pin === pin),
    rebases: ordered.filter((line): line is ScoredRebase => line.kind === 'rebase' && line.pin === pin),
  }))
}

export function readRunLog(runDir: string): LogRead {
  const runId = basename(runDir)
  const files = logFiles(runDir)
  if (files.length === 0) return {ok: false, errors: [`no <pin>/<variantId>.jsonl log under ${runDir}`]}
  const read = files.map((file) => readFileLines(file, runId))
  const lines = read.flatMap((entry) => entry.lines)
  const errors = [
    ...files.flatMap((file) => reservedErrors(file)),
    ...read.flatMap((entry) => entry.errors),
    ...duplicateErrors(lines),
    ...files.flatMap((file) => startingSpecErrors(runDir, file)),
  ]
  if (errors.length > 0) return {ok: false, errors}
  return {ok: true, log: {runId, pins: groupByPin(files, lines)}}
}
