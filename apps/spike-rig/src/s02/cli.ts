import {execFile} from 'node:child_process'
import {mkdir, rm, writeFile} from 'node:fs/promises'
import {cpus, totalmem} from 'node:os'
import {join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {validateRun} from '../validate-run.js'
import {launchSession, prepareExtension, type Session} from './browser.js'
import {decideExit, evaluatePredicates} from './evaluate.js'
import {startFixtureServer, withPort} from './fixture-server.js'
import {measureSite, type RunConfig} from './measure.js'
import {
  COLD_LOADS,
  CONTENTION_LOAD,
  CPU_THROTTLE,
  DOM_FLICKER_MS,
  MAIN_THREAD_P95_MS,
  SETTLE_MS,
  SITES_REQUIRED,
  SITE_COUNT,
  WARM_LOADS,
  type SiteMeasurement,
  type SiteSpec,
} from './model.js'
import {hostPermissionFor, loadPilotSites, loadRosterSites, matchPatternFor, PILOT_DIR} from './sites.js'
import {buildSummary} from './summary.js'

const exec = promisify(execFile)

const WORKTREE = fileURLToPath(new URL('../../../../', import.meta.url))
const DEFAULT_EXTENSION_DIST = fileURLToPath(new URL('../../../extension/dist/', import.meta.url))
const NAVIGATION_SETTLE_MS = 400

const USAGE = [
  'usage: s02 --runs-dir <dir> [--sites pilot|roster] [--slice-id <id>] [--only <siteKey,...>]',
  '           [--cold <n>] [--warm <n>] [--settle-ms <n>] [--check-only] [--extension-dir <dir>] [--max-load <n>]',
  '           [--quiet-lease] [--h19-approved]',
].join('\n')

type Options = {
  runsDir: string
  sites: 'pilot' | 'roster'
  sliceId: string
  only: string[]
  cold: number
  warm: number
  checkOnly: boolean
  extensionDir: string
  maxLoad: number
  settleMs: number
  quietLease: boolean
  h19Approved: boolean
}

function flagValue(args: readonly string[], flag: string): string | undefined {
  const index = args.indexOf(flag)
  return index < 0 ? undefined : args[index + 1]
}

function readCount(args: readonly string[], flag: string, fallback: number): number {
  const raw = flagValue(args, flag)
  const parsed = raw === undefined ? fallback : Number(raw)
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback
}

function readFlags(args: readonly string[]) {
  const checkOnly = args.includes('--check-only')
  return {
    sliceId: flagValue(args, '--slice-id') ?? '0.29',
    only: (flagValue(args, '--only') ?? '').split(',').filter((key) => key !== ''),
    cold: checkOnly ? 0 : readCount(args, '--cold', COLD_LOADS),
    warm: checkOnly ? 0 : readCount(args, '--warm', WARM_LOADS),
    checkOnly,
    maxLoad: Number(flagValue(args, '--max-load') ?? CONTENTION_LOAD),
    settleMs: readCount(args, '--settle-ms', SETTLE_MS),
    quietLease: args.includes('--quiet-lease'),
    h19Approved: args.includes('--h19-approved'),
  }
}

function parseOptions(args: readonly string[]): Options | string {
  const runsDir = flagValue(args, '--runs-dir')
  const sites = flagValue(args, '--sites') ?? 'pilot'
  if (runsDir === undefined || (sites !== 'pilot' && sites !== 'roster')) return USAGE
  return {
    ...readFlags(args),
    runsDir: resolve(runsDir),
    sites,
    extensionDir: resolve(flagValue(args, '--extension-dir') ?? DEFAULT_EXTENSION_DIST),
  }
}

function stamp(now: Date): string {
  const iso = now.toISOString()
  return `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}Z`
}

async function repoSha(): Promise<string> {
  return (await exec('git', ['rev-parse', 'HEAD'], {cwd: WORKTREE})).stdout.trim()
}

function machine(): {cpuModel: string; cores: number; memGb: number} {
  return {
    cpuModel: cpus()[0]?.model ?? 'unknown',
    cores: cpus().length,
    memGb: Math.round((totalmem() / 2 ** 30) * 10) / 10,
  }
}

function labelFor(options: Options, sites: readonly SiteMeasurement[]): string {
  if (options.sites === 'pilot') {
    return `NON-BINDING pilot: ${sites.length} local fixture Sites served from the worktree, never a third-party page. The four S-02 predicates need ${SITE_COUNT} Sites, so each is UNDECIDED here and the numbers below are not evidence for G-02.4.`
  }
  if (sites.length !== SITE_COUNT || options.checkOnly) {
    return `NON-BINDING partial roster run: ${sites.length} of ${SITE_COUNT} Sites${options.checkOnly ? ', applicability check only (no loads)' : ''}.`
  }
  return `Roster run of ${SITE_COUNT} Sites. quietLease ${options.quietLease ? 'asserted by the operator flag' : 'not asserted'}.`
}

async function loadSpecs(options: Options, port: number | undefined): Promise<SiteSpec[]> {
  const all = options.sites === 'pilot' ? await loadPilotSites() : await loadRosterSites()
  const chosen = options.only.length === 0 ? all : all.filter((site) => options.only.includes(site.siteKey))
  return port === undefined ? chosen : chosen.map((site) => ({...site, url: withPort(site.url, port)}))
}

async function writeRunFiles(
  runDir: string,
  runId: string,
  options: Options,
  args: readonly string[],
  window: [Date, Date],
  sites: readonly SiteMeasurement[],
): Promise<number> {
  const predicates = evaluatePredicates(sites)
  const exit = decideExit(predicates)
  const label = labelFor(options, sites)
  const manifest = {
    v: 1,
    spike: 'S-02',
    sliceId: options.sliceId,
    startedAt: window[0].toISOString(),
    endedAt: window[1].toISOString(),
    repoSha: await repoSha(),
    node: process.version,
    machine: machine(),
    command: `node apps/spike-rig/src/s02/main.ts ${args.join(' ')}`,
    ...(options.quietLease ? {quietLease: true} : {}),
  }
  const result = {
    v: 1,
    runId,
    exit,
    notes: label,
    spike: 'S-02',
    limits: {
      sites: SITE_COUNT,
      sitesRequired: SITES_REQUIRED,
      mainThreadP95Ms: MAIN_THREAD_P95_MS,
      domFlickerMs: DOM_FLICKER_MS,
      cpuThrottle: CPU_THROTTLE,
      coldLoads: COLD_LOADS,
      warmLoads: WARM_LOADS,
    },
    predicates,
  }
  const loads = sites.map((site) => ({siteKey: site.siteKey, loadAverage: site.loadAverage}))
  const files: [string, unknown][] = [
    ['manifest.json', manifest],
    ['result.json', result],
    ['summary.json', buildSummary(sites, label, predicates)],
    ['loadavg.json', {startedAt: window[0].toISOString(), sites: loads}],
    ['samples.json', sites],
  ]
  for (const [name, content] of files) await writeFile(join(runDir, name), `${JSON.stringify(content, null, 2)}\n`)
  const validation = validateRun(runDir)
  process.stdout.write(
    `${runDir}\n${label}\nexit ${exit}; validate-run ${validation.ok ? 'ok' : validation.errors.join(' | ')}\n`,
  )
  return validation.ok ? 0 : 1
}

function configFor(options: Options): RunConfig {
  return {
    coldLoads: options.cold,
    warmLoads: options.warm,
    cpuThrottle: CPU_THROTTLE,
    settleMs: options.settleMs,
    navigationSettleMs: Math.min(options.settleMs, NAVIGATION_SETTLE_MS),
    maxLoad: options.maxLoad,
  }
}

async function measureAll(
  options: Options,
  runDir: string,
  specs: readonly SiteSpec[],
  sessions: {withExtension: Session; without: Session},
): Promise<SiteMeasurement[]> {
  const measured: SiteMeasurement[] = []
  for (const spec of specs) {
    const site = await measureSite(sessions, configFor(options), spec, matchPatternFor(spec.url))
    await writeFile(join(runDir, `site-${spec.siteKey}.json`), `${JSON.stringify(site, null, 2)}\n`)
    measured.push(site)
  }
  return measured
}

export async function runS02(args: readonly string[]): Promise<number> {
  const options = parseOptions(args)
  if (typeof options === 'string') {
    process.stderr.write(`${options}\n`)
    return 2
  }
  if (options.sites === 'roster' && !options.h19Approved) {
    process.stderr.write(
      'refused: the roster Sites are third-party pages. D19 holds until H-19 is approved; pass --h19-approved only after it is.\n',
    )
    return 2
  }
  const startedAt = new Date()
  const runId = `${stamp(startedAt)}-${options.sliceId}`
  const runDir = join(options.runsDir, runId)
  const workDir = join(runDir, '.work')
  await mkdir(workDir, {recursive: true})
  const server = options.sites === 'pilot' ? await startFixtureServer(PILOT_DIR) : undefined
  const specs = await loadSpecs(options, server?.port)
  const offline = options.sites === 'pilot'
  const extensionDir = await prepareExtension(options.extensionDir, join(workDir, 'extension'), [
    ...new Set(specs.map((spec) => hostPermissionFor(spec.url))),
  ])
  const withExtension = await launchSession({userDataDir: join(workDir, 'profile-with'), offline, extensionDir})
  const without = await launchSession({userDataDir: join(workDir, 'profile-without'), offline})
  try {
    const sites = await measureAll(options, runDir, specs, {withExtension, without})
    return await writeRunFiles(runDir, runId, options, args, [startedAt, new Date()], sites)
  } finally {
    await withExtension.close()
    await without.close()
    await server?.close()
    await rm(workDir, {recursive: true, force: true})
  }
}
