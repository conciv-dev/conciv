import {existsSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import type {z} from 'zod'
import {duplicateErrors} from './intake.js'
import {CatalogueRowSchema, GuardRecordSchema, type CatalogueRow, type GuardRecord} from './schema.js'

export type Loaded<T> = {ok: true; values: T[]} | {ok: false; errors: string[]}

async function readJsonl<T>(path: string, schema: z.ZodType<T>): Promise<Loaded<T>> {
  if (!existsSync(path)) return {ok: false, errors: [`${path} does not exist`]}
  const lines = (await readFile(path, 'utf8')).split('\n').filter((line) => line.trim() !== '')
  const values: T[] = []
  const errors: string[] = []
  lines.forEach((line, index) => {
    try {
      const parsed = schema.safeParse(JSON.parse(line))
      if (parsed.success) values.push(parsed.data)
      else errors.push(...parsed.error.issues.map((issue) => `${path} line ${index + 1}: ${issue.message}`))
    } catch {
      errors.push(`${path} line ${index + 1}: not JSON`)
    }
  })
  if (errors.length === 0 && values.length === 0) errors.push(`${path} holds no records`)
  return errors.length > 0 ? {ok: false, errors} : {ok: true, values}
}

export async function readCatalogue(path: string): Promise<Loaded<CatalogueRow>> {
  const loaded = await readJsonl(path, CatalogueRowSchema)
  if (!loaded.ok) return loaded
  const duplicates = duplicateErrors(loaded.values)
  return duplicates.length > 0 ? {ok: false, errors: duplicates} : loaded
}

export function readGuardRecords(path: string): Promise<Loaded<GuardRecord>> {
  return readJsonl(path, GuardRecordSchema)
}
