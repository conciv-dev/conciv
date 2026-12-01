import {mkdir, rename, writeFile} from 'node:fs/promises'
import {dirname} from 'node:path'
import {parseCsv} from './csv.js'
import {CATALOGUE_COLUMNS, CatalogueRowSchema, type CatalogueRow} from './schema.js'

export type IntakeResult = {ok: true; rows: CatalogueRow[]} | {ok: false; errors: string[]}

const FLAGS = {true: true, false: false}

function readFlag(value: string): boolean | string {
  const key = value.trim().toLowerCase()
  return key === 'true' || key === 'false' ? FLAGS[key] : value
}

function readCell(value: string | undefined): string | undefined {
  const trimmed = value?.trim() ?? ''
  return trimmed === '' ? undefined : trimmed
}

function headerErrors(header: readonly string[]): string[] {
  const names = header.map((name) => name.trim())
  const missing = CATALOGUE_COLUMNS.filter((column) => !names.includes(column))
  const unknown = names.filter((name) => !CATALOGUE_COLUMNS.some((column) => column === name))
  const duplicated = names.filter((name, index) => names.indexOf(name) !== index)
  return [
    ...missing.map((column) => `missing required column ${column}`),
    ...unknown.map((name) => `unknown column ${JSON.stringify(name)}`),
    ...duplicated.map((name) => `duplicate column ${name}`),
  ]
}

function readCells(header: readonly string[], record: readonly string[]): Record<string, string | undefined> {
  return Object.fromEntries(header.map((name, index) => [name.trim(), record[index]]))
}

function readRow(cells: Record<string, string | undefined>, line: number): {row?: CatalogueRow; errors: string[]} {
  const parsed = CatalogueRowSchema.safeParse({
    requestId: readCell(cells.requestId),
    siteKey: readCell(cells.siteKey),
    text: cells.text,
    sensitive: readFlag(cells.sensitive ?? ''),
    sensitiveKind: readCell(cells.sensitiveKind),
    source: readCell(cells.source),
  })
  if (parsed.success) return {row: parsed.data, errors: []}
  return {
    errors: parsed.error.issues.map((issue) => `line ${line}: ${issue.path.join('.') || '(row)'}: ${issue.message}`),
  }
}

export function duplicateErrors(rows: readonly CatalogueRow[]): string[] {
  const seen = new Set<string>()
  const errors: string[] = []
  for (const row of rows) {
    if (seen.has(row.requestId)) errors.push(`duplicate requestId ${row.requestId}`)
    seen.add(row.requestId)
  }
  return errors
}

export function intakeCsv(input: string): IntakeResult {
  const parsed = parseCsv(input)
  if (!parsed.ok) return {ok: false, errors: [parsed.error]}
  const [header, ...records] = parsed.records
  if (header === undefined) return {ok: false, errors: ['the CSV is empty']}
  const structure = headerErrors(header)
  if (structure.length > 0) return {ok: false, errors: structure}
  if (records.length === 0) return {ok: false, errors: ['the CSV has a header and no rows']}
  const read = records.map((record, index) => {
    const line = index + 2
    if (record.length !== header.length) {
      return {errors: [`line ${line}: expected ${header.length} fields, found ${record.length}`]}
    }
    return readRow(readCells(header, record), line)
  })
  const rows = read.flatMap((entry) => (entry.row === undefined ? [] : [entry.row]))
  const errors = [...read.flatMap((entry) => entry.errors), ...duplicateErrors(rows)]
  return errors.length > 0 ? {ok: false, errors} : {ok: true, rows}
}

export function formatJsonl(rows: readonly unknown[]): string {
  return rows.map((row) => `${JSON.stringify(row)}\n`).join('')
}

export async function writeFileAtomic(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), {recursive: true})
  const temp = `${path}.tmp-${process.pid}`
  await writeFile(temp, content)
  await rename(temp, path)
}
