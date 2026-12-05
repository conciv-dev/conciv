import {execFileSync} from 'node:child_process'
import {existsSync, readdirSync, readFileSync, realpathSync} from 'node:fs'
import {join, relative} from 'node:path'

export type PlannedPackage = {
  name: string
  dir: string
  scripts: string[]
  dependencies: string[]
  harnessClis: boolean
  browser: boolean
}

type PlannedEntry = Pick<PlannedPackage, 'name' | 'browser'>

export type ShardPlan = {shard: string; packages: string[]}

export type E2eShardPlan = {shard: string; harnesses: boolean; packages: string[]}

type ShardSizing = {
  targetMs: number
  overheadMs: number
  minShards: number
  maxShards: number
  bootstrapShards: number
  splitHeavy: boolean
  browserPerShard: number
}

const DEDICATED_JOB_SCRIPT = 'storybook'

const E2E_SCRIPT = 'test:e2e'

const TARGET_SHARD_MS = 150_000
const DEFAULT_PACKAGE_MS = 5_000
const BROWSER_SUITES_PER_SHARD = 2

const PACKAGE_SHARD_SIZING: ShardSizing = {
  targetMs: TARGET_SHARD_MS,
  overheadMs: 0,
  minShards: 2,
  maxShards: 8,
  bootstrapShards: 4,
  splitHeavy: true,
  browserPerShard: BROWSER_SUITES_PER_SHARD,
}

export const E2E_SHARD_SIZING: ShardSizing = {
  targetMs: 300_000,
  overheadMs: 30_000,
  minShards: 2,
  maxShards: 5,
  bootstrapShards: 3,
  splitHeavy: false,
  browserPerShard: Number.POSITIVE_INFINITY,
}

const VALID_PACKAGE_NAME = /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function readKeys(value: unknown): string[] {
  return isRecord(value) ? Object.keys(value) : []
}

const BROWSER_TEST_FILE = /\.e2e\.test\.[^/]+$/

function hasBrowserTests(dir: string): boolean {
  const e2eDir = join(dir, 'test', 'e2e')
  if (!existsSync(e2eDir)) return false
  return readdirSync(e2eDir, {recursive: true, encoding: 'utf8'}).some((file) => BROWSER_TEST_FILE.test(file))
}

function readPlannedPackage(dir: string): PlannedPackage {
  const manifestPath = join(dir, 'package.json')
  const manifest: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'))
  if (!isRecord(manifest) || typeof manifest.name !== 'string' || !VALID_PACKAGE_NAME.test(manifest.name))
    throw new Error(`no valid package name in ${manifestPath}`)
  return {
    name: manifest.name,
    dir,
    scripts: readKeys(manifest.scripts),
    dependencies: [...readKeys(manifest.dependencies), ...readKeys(manifest.devDependencies)],
    harnessClis: isRecord(manifest.conciv) && manifest.conciv.harnessClis === true,
    browser: hasBrowserTests(dir),
  }
}

function listWorkspaceDirs(rootDir: string): string[] {
  const listed: unknown = JSON.parse(
    execFileSync('pnpm', ['ls', '--recursive', '--depth', '-1', '--json'], {
      cwd: rootDir,
      encoding: 'utf8',
      maxBuffer: 50_000_000,
      stdio: ['ignore', 'pipe', 'pipe'],
    }),
  )
  if (!Array.isArray(listed)) throw new Error('pnpm ls --json did not list the workspace')
  const root = realpathSync(rootDir)
  return listed.flatMap((entry: unknown) =>
    isRecord(entry) && typeof entry.path === 'string' && entry.path !== root
      ? [join(rootDir, relative(root, entry.path))]
      : [],
  )
}

export function workspacePackages(rootDir: string): PlannedPackage[] {
  return listWorkspaceDirs(rootDir)
    .map(readPlannedPackage)
    .toSorted((a, b) => a.name.localeCompare(b.name))
}

export function hasDedicatedJob(entry: PlannedPackage): boolean {
  return entry.scripts.includes(DEDICATED_JOB_SCRIPT)
}

export function isE2eApp(entry: PlannedPackage): boolean {
  return entry.scripts.includes(E2E_SCRIPT)
}

export function plannedPackages(rootDir: string): PlannedPackage[] {
  return workspacePackages(rootDir).filter((entry) => !hasDedicatedJob(entry) && !isE2eApp(entry))
}

export function e2ePackages(rootDir: string): PlannedPackage[] {
  return workspacePackages(rootDir).filter(isE2eApp)
}

export function planE2eShards(
  packages: Pick<PlannedPackage, 'name' | 'harnessClis' | 'browser'>[],
  timings: Record<string, number>,
): E2eShardPlan[] {
  const needHarnessClis = packages.filter((entry) => entry.harnessClis).map(({name}) => name)
  return planShards(packages, timings, E2E_SHARD_SIZING).map((plan) => ({
    shard: plan.shard,
    harnesses: plan.packages.some((name) => needHarnessClis.includes(name)),
    packages: plan.packages,
  }))
}

const PART_SEPARATOR = '#'

type PackagePart = {name: string; part: {index: number; count: number} | null}

export function readPackagePart(entry: string): PackagePart {
  const [name = entry, part] = entry.split(PART_SEPARATOR)
  const match = part === undefined ? null : /^(\d+)\/(\d+)$/.exec(part)
  if (match === null) return {name, part: null}
  return {name, part: {index: Number(match[1]), count: Number(match[2])}}
}

type WeightedEntry = PlannedEntry & {weightMs: number}

function partCount(entry: WeightedEntry, sizing: ShardSizing, limit: number): number {
  if (!sizing.splitHeavy) return 1
  return Math.max(Math.min(Math.ceil(entry.weightMs / sizing.targetMs), limit), 1)
}

function splitHeavy(entry: WeightedEntry, count: number): WeightedEntry[] {
  if (count < 2) return [entry]
  return Array.from({length: count}, (_, index) => ({
    ...entry,
    name: `${entry.name}${PART_SEPARATOR}${index + 1}/${count}`,
    weightMs: entry.weightMs / count,
  }))
}

export function planShards(
  packages: PlannedEntry[],
  timings: Record<string, number>,
  sizing: ShardSizing = PACKAGE_SHARD_SIZING,
): ShardPlan[] {
  if (packages.length === 0) return []
  const measured = packages.map((entry) => ({
    ...entry,
    weightMs: (timings[entry.name] ?? DEFAULT_PACKAGE_MS) + sizing.overheadMs,
  }))
  const totalMs = measured.reduce((sum, entry) => sum + entry.weightMs, 0)
  const measuredCount = Math.max(Math.ceil(totalMs / sizing.targetMs), sizing.minShards, 1)
  const entryCount = measured.reduce((sum, entry) => sum + partCount(entry, sizing, sizing.maxShards), 0)
  const browserCount = measured
    .filter((entry) => entry.browser)
    .reduce((sum, entry) => sum + partCount(entry, sizing, sizing.maxShards), 0)
  const browserShards = Math.ceil(browserCount / sizing.browserPerShard)
  if (browserShards > sizing.maxShards)
    throw new Error(
      `${browserCount} browser suites need ${browserShards} shards at ${sizing.browserPerShard} per shard, over the limit of ${sizing.maxShards}`,
    )
  const shardCount = Math.min(
    Math.max(
      Object.keys(timings).length === 0 ? Math.max(measuredCount, sizing.bootstrapShards) : measuredCount,
      browserShards,
    ),
    sizing.maxShards,
    entryCount,
  )
  const weighted = measured
    .flatMap((entry) => splitHeavy(entry, partCount(entry, sizing, shardCount)))
    .toSorted((a, b) => b.weightMs - a.weightMs || a.name.localeCompare(b.name))
  const bins = Array.from({length: shardCount}, (_, index) => ({
    shard: `shard-${index + 1}`,
    loadMs: 0,
    browsers: 0,
    members: [] as PlannedEntry[],
  }))
  for (const entry of weighted) {
    const owner = readPackagePart(entry.name).name
    const free = bins.filter(
      (bin) =>
        !bin.members.some((member) => readPackagePart(member.name).name === owner) &&
        (!entry.browser || bin.browsers < sizing.browserPerShard),
    )
    const [first, ...rest] = free
    if (first === undefined)
      throw new Error(
        `no shard can take ${entry.name}: every shard holds ${sizing.browserPerShard} browser suites or a part of it`,
      )
    const lightest = rest.reduce((best, bin) => (bin.loadMs < best.loadMs ? bin : best), first)
    lightest.loadMs += entry.weightMs
    if (entry.browser) lightest.browsers += 1
    lightest.members.push(entry)
  }
  return bins.map((bin) => ({
    shard: bin.shard,
    packages: bin.members.map((member) => member.name).toSorted((a, b) => a.localeCompare(b)),
  }))
}

export function parseTimings(raw: string): Record<string, number> {
  const parsed: unknown = JSON.parse(raw)
  if (!isRecord(parsed)) return {}
  const measured = Object.entries(parsed).filter(
    (entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] >= 0,
  )
  const byPackage = Object.groupBy(measured, ([name]) => readTimedPackage(name))
  return Object.fromEntries(
    Object.entries(byPackage).map(([name, entries = []]) => [
      name,
      entries.reduce((sum, [, timeMs]) => sum + timeMs, 0),
    ]),
  )
}

function readTimedPackage(timedName: string): string {
  return timedName.split(' ', 1)[0] ?? timedName
}
