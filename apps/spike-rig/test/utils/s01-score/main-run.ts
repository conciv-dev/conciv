import {spawnSync} from 'node:child_process'
import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs'
import {join, relative} from 'node:path'
import {z} from 'zod'
import {MAIN} from './paths.js'
import {PIN_CHEAP, type RunFixture} from './run-fixture.js'

export type MainRun = {status: number | null; stdout: string; stderr: string}

const ReportSchema = z.looseObject({
  pins: z.array(
    z.looseObject({
      turns: z.looseObject({
        total: z.number(),
        recorded: z.number(),
        infra: z.array(z.string()),
        missing: z.array(z.string()),
      }),
    }),
  ),
  rebase: z.array(z.looseObject({siteKey: z.string(), note: z.string()})),
})

const RecordsSchema = z.looseObject({records: z.array(z.looseObject({siteKey: z.string()}))})

export function runMain(args: readonly string[]): MainRun {
  const run = spawnSync(process.execPath, [MAIN, ...args], {encoding: 'utf8'})
  return {status: run.status, stdout: run.stdout, stderr: run.stderr}
}

export function mainArgs(fixture: RunFixture, extra: readonly string[] = []): string[] {
  return [
    fixture.runDir,
    '--cheapest-first',
    PIN_CHEAP,
    '--corpus',
    fixture.corpusDir ?? '',
    '--sheets',
    fixture.sheetsDir,
    ...extra,
  ]
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'))
}

export function readFullReport(fixture: RunFixture): z.infer<typeof ReportSchema> {
  return ReportSchema.parse(readJson(join(fixture.runDir, 'score', 'report.json')))
}

export function measuredSites(fixture: RunFixture): string[] {
  const parsed = RecordsSchema.parse(readJson(join(fixture.runDir, 'score', 'rebase-measurements.json')))
  return parsed.records.map((record) => record.siteKey)
}

export function resultExit(fixture: RunFixture): string | undefined {
  const path = join(fixture.runDir, 'result.json')
  if (!existsSync(path)) return undefined
  return z.looseObject({exit: z.string()}).parse(readJson(path)).exit
}

export function hasScoreFile(fixture: RunFixture, ...names: string[]): boolean {
  return existsSync(join(fixture.runDir, 'score', ...names))
}

export function listScoreDir(fixture: RunFixture): string[] {
  const dir = join(fixture.runDir, 'score')
  return existsSync(dir) ? readdirSync(dir) : []
}

export function listStaging(fixture: RunFixture): string[] {
  return readdirSync(fixture.runDir).filter((name) => name.startsWith('.score-staging-'))
}

export function readTree(dir: string): Record<string, string> {
  const walk = (current: string): string[] =>
    readdirSync(current).flatMap((name) => {
      const path = join(current, name)
      return statSync(path).isDirectory() ? walk(path) : [path]
    })
  return Object.fromEntries(walk(dir).map((path) => [relative(dir, path), readFileSync(path).toString('base64')]))
}

const VerdictSchema = z.looseObject({exit: z.unknown()})

function listFiles(dir: string): string[] {
  return readdirSync(dir, {withFileTypes: true}).flatMap((entry) =>
    entry.isDirectory() ? listFiles(join(dir, entry.name)) : [join(dir, entry.name)],
  )
}

function readsPass(path: string): boolean {
  if (!path.endsWith('.json')) return false
  const text = readFileSync(path, 'utf8')
  if (text.trim() === '') return false
  const parsed = VerdictSchema.safeParse(JSON.parse(text))
  if (!parsed.success) return false
  const exit = parsed.data.exit
  return exit === 'pass' || (typeof exit === 'object' && exit !== null && 'verdict' in exit && exit.verdict === 'pass')
}

export function filesReadingPass(fixture: RunFixture): string[] {
  return listFiles(fixture.runDir)
    .filter((path) => readsPass(path))
    .map((path) => relative(fixture.runDir, path))
}
