import {existsSync, readdirSync, readFileSync} from 'node:fs'
import {basename, isAbsolute, join, posix, relative, resolve} from 'node:path'
import {DriverLineSchema, isCanonicalToolName, type DriverLine, type DriverRebaseRecord} from './records.js'
import {CAPTURES_DIR, SPEC_FILE, turnDirName, variantDir} from './layout.js'

const JSONL = '.jsonl'

export type LogCheck = {ok: boolean; files: number; lines: number; errors: string[]}

type LogFile = {pin: string; variantId: string; path: string}

function listLogs(runDir: string): LogFile[] {
  return readdirSync(runDir, {withFileTypes: true})
    .filter((entry) => entry.isDirectory() && entry.name !== CAPTURES_DIR)
    .flatMap((dir) =>
      readdirSync(join(runDir, dir.name))
        .filter((name) => name.endsWith(JSONL))
        .map((name) => ({pin: dir.name, variantId: name.slice(0, -JSONL.length), path: join(runDir, dir.name, name)})),
    )
    .toSorted((a, b) => a.path.localeCompare(b.path))
}

function parseRow(row: string, where: string): {line?: DriverLine; errors: string[]} {
  try {
    const parsed = DriverLineSchema.safeParse(JSON.parse(row))
    if (parsed.success) return {line: parsed.data, errors: []}
    return {errors: parsed.error.issues.map((issue) => `${where}: ${issue.path.join('.')}: ${issue.message}`)}
  } catch {
    return {errors: [`${where}: not JSON`]}
  }
}

function captureProblems(line: DriverRebaseRecord, where: string): string[] {
  const base = `${CAPTURES_DIR}/${line.siteKey}/`
  const normalized = posix.normalize(line.capturePath)
  if (!isAbsolute(line.capturePath) && normalized.startsWith(base)) return []
  return [`${where}: capturePath ${line.capturePath} is not under ${base} of the run directory`]
}

function overlayProblems(runDir: string, file: LogFile, path: string, required: boolean, where: string): string[] {
  const dir = variantDir({runDir, pin: file.pin, variantId: file.variantId})
  const inside = relative(dir, resolve(dir, path))
  if (isAbsolute(path) || inside.startsWith('..') || isAbsolute(inside))
    return [`${where}: overlay path ${path} is not under ${file.pin}/${file.variantId}/`]
  return !required || existsSync(join(dir, inside))
    ? []
    : [`${where}: overlay ${file.pin}/${file.variantId}/${path} is missing`]
}

function rebaseProblems(runDir: string, line: DriverLine, file: LogFile, where: string): string[] {
  if (line.kind !== 'rebase') return []
  return [
    ...captureProblems(line, where),
    ...overlayProblems(runDir, file, line.originalOverlayPath, true, where),
    ...overlayProblems(runDir, file, line.regeneratedOverlayPath, line.ok, where),
  ]
}

function lineProblems(runDir: string, line: DriverLine, file: LogFile, runId: string, where: string): string[] {
  const names = line.kind === 'turn' ? line.toolCalls.map((call) => call.name) : []
  return [
    ...rebaseProblems(runDir, line, file, where),
    ...(line.runId === runId ? [] : [`${where}: runId ${line.runId} is not the run directory ${runId}`]),
    ...(line.pin === file.pin ? [] : [`${where}: pin ${line.pin} is not the directory ${file.pin}`]),
    ...(line.variantId === file.variantId ? [] : [`${where}: variantId ${line.variantId} is not the file`]),
    ...names.filter((name) => !isCanonicalToolName(name)).map((name) => `${where}: tool name ${name} is not canonical`),
  ]
}

function duplicateTurns(parsed: readonly {where: string; line?: DriverLine | undefined}[]): string[] {
  const seen = new Set<number>()
  return parsed.flatMap(({where, line}) => {
    if (line?.kind !== 'turn') return []
    if (!seen.has(line.turnIndex)) {
      seen.add(line.turnIndex)
      return []
    }
    return [`${where}: turn ${line.turnIndex} is recorded twice`]
  })
}

function checkFile(runDir: string, file: LogFile, runId: string): {lines: number; errors: string[]} {
  const rows = readFileSync(file.path, 'utf8')
    .split('\n')
    .map((row, index) => ({row, where: `${file.pin}/${file.variantId}${JSONL}:${index + 1}`}))
    .filter(({row}) => row.trim() !== '')
  const parsed = rows.map(({row, where}) => ({where, ...parseRow(row, where)}))
  const starting = join(runDir, file.pin, file.variantId, turnDirName(0), SPEC_FILE)
  return {
    lines: rows.length,
    errors: [
      ...parsed.flatMap((entry) => entry.errors),
      ...duplicateTurns(parsed),
      ...parsed.flatMap((entry) =>
        entry.line === undefined ? [] : lineProblems(runDir, entry.line, file, runId, entry.where),
      ),
      ...(existsSync(starting) ? [] : [`${file.pin}/${file.variantId}/${turnDirName(0)}/${SPEC_FILE} is missing`]),
    ],
  }
}

export function checkRunLogs(runDir: string): LogCheck {
  const files = listLogs(runDir)
  if (files.length === 0)
    return {ok: false, files: 0, lines: 0, errors: [`no <pin>/<variantId>${JSONL} under ${runDir}`]}
  const checked = files.map((file) => checkFile(runDir, file, basename(runDir)))
  const errors = checked.flatMap((entry) => entry.errors)
  return {
    ok: errors.length === 0,
    files: files.length,
    lines: checked.reduce((sum, entry) => sum + entry.lines, 0),
    errors,
  }
}
