import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {loadConfig} from '@unocss/config'
import {createGenerator, type UnoGenerator} from '@unocss/core'
import {escapeRegExp} from 'es-toolkit'
import {execa} from 'execa'
import {minimatch} from 'minimatch'
import {z} from 'zod'
import {COMPILER_LIMIT, mapInChunks} from './workspace.ts'
import {causeFrom, publishErrors} from './errors/errors.ts'

const LINT_CONFIG = '.oxlintrc.json'
const RULE = 'unocss/blocklist'
const SOURCE_PATHSPECS = ['*.ts', '*.tsx']
const GLOB = /[*?{}[\]]/
const BOUNDARY = '[\\s\'"`;{}]'

const lintConfigSchema = z.looseObject({
  ignorePatterns: z.array(z.string()).optional(),
  overrides: z
    .array(z.looseObject({files: z.array(z.string()), rules: z.record(z.string(), z.unknown()).optional()}))
    .optional(),
})

type Generators = {open: UnoGenerator; blocking: UnoGenerator}

export async function assertNoBlockedUnoClasses(cwd: string): Promise<void> {
  const [exempt, generators, tracked] = await Promise.all([
    readExemptPatterns(cwd),
    readGenerators(cwd),
    trackedSources(cwd),
  ])
  const allowlist = new Set(exempt.filter((pattern) => !GLOB.test(pattern)))
  const globs = exempt.filter((pattern) => GLOB.test(pattern))
  const scanned = tracked.filter((path) => !globs.some((glob) => minimatch(path, glob, {dot: true})))
  const results = await mapInChunks(scanned, COMPILER_LIMIT, async (path) => ({
    path,
    hits: await findBlockedClasses(generators, path, await readFile(join(cwd, path), 'utf8')),
  }))
  const blocked = results.filter(({path}) => !allowlist.has(path)).flatMap(({hits}) => hits)
  const offending = new Set(results.filter(({hits}) => hits.length > 0).map(({path}) => path))
  const stale = [...allowlist].filter((path) => !offending.has(path)).toSorted()
  if (blocked.length === 0 && stale.length === 0) return
  throw publishErrors.UNO_CLASS_BLOCKED({blocked, stale})
}

async function readExemptPatterns(cwd: string): Promise<string[]> {
  const path = join(cwd, LINT_CONFIG)
  const text = await readFile(path, 'utf8')
  const result = lintConfigSchema.safeParse(parseJson(path, text))
  if (!result.success) throw publishErrors.INVALID_LINT_CONFIG({path, reason: result.error.message})
  const ignored = (result.data.ignorePatterns ?? []).flatMap((pattern) => [`**/${pattern}`, `**/${pattern}/**`])
  const off = (result.data.overrides ?? [])
    .filter((entry) => entry.rules?.[RULE] === 'off')
    .flatMap((entry) => entry.files)
  return [...ignored, ...off]
}

function parseJson(path: string, text: string): unknown {
  try {
    return JSON.parse(text)
  } catch (error: unknown) {
    throw publishErrors.INVALID_JSON({path, ...causeFrom(error)})
  }
}

async function readGenerators(cwd: string): Promise<Generators> {
  const {config} = await loadConfig(cwd)
  const [open, blocking] = await Promise.all([
    createGenerator({...config, blocklist: [], warn: false}),
    createGenerator({...config, warn: false}),
  ])
  return {open, blocking}
}

async function trackedSources(cwd: string): Promise<string[]> {
  const {stdout} = await execa('git', ['ls-files', '-z', '--', ...SOURCE_PATHSPECS], {cwd})
  return stdout.split('\0').filter(Boolean).toSorted()
}

async function findBlockedClasses({open, blocking}: Generators, path: string, code: string): Promise<string[]> {
  const {matched} = await open.generate(code, {id: path, preflights: false, safelist: false, minify: true})
  const lines = code.split('\n')
  const hits = await Promise.all(
    [...matched].map(async (raw) => {
      const rule = await readBlockedRule(blocking, raw)
      if (rule === undefined) return []
      return findLines(lines, raw).map((line) => ({line, text: `${path}:${line}: ${raw}: ${rule}`}))
    }),
  )
  return hits
    .flat()
    .toSorted((a, b) => a.line - b.line || a.text.localeCompare(b.text))
    .map(({text}) => text)
}

async function readBlockedRule(uno: UnoGenerator, raw: string): Promise<string | undefined> {
  const variants = await uno.matchVariants(raw)
  const found = [raw, ...variants.map((variant) => variant[1])]
    .map((body) => uno.getBlocked(body))
    .find((rule) => rule !== undefined)
  if (found === undefined) return undefined
  const message = found[1]?.message ?? 'blocked'
  return typeof message === 'function' ? message(raw) : message
}

function findLines(lines: string[], raw: string): number[] {
  const bounded = new RegExp(`(?<=^|${BOUNDARY})${escapeRegExp(raw)}(?=$|${BOUNDARY})`)
  const numbers = (test: (text: string) => boolean) => lines.flatMap((text, index) => (test(text) ? [index + 1] : []))
  const exact = numbers((text) => bounded.test(text))
  return exact.length > 0 ? exact : numbers((text) => text.includes(raw))
}
