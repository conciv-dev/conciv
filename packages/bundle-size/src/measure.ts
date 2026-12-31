import {tmpdir} from 'node:os'
import {gzipSync} from 'node:zlib'
import {join, relative} from 'node:path'
import {execFileSync} from 'node:child_process'
import {bundleSizeErrors} from './errors/errors.ts'
import {existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync} from 'node:fs'

type PackageSize = {name: string; raw: number; gzip: number; files: number}

const PACKAGE_DIRECTORIES = ['packages', 'packages/plugins']
const BUNDLED_EXTENSIONS = ['.js', '.mjs', '.cjs', '.css']
const WIDGET_DIST = 'packages/app/dist'
const WIDGET_LOADER = 'packages/app/dist/conciv-widget.global.js'
const WIDGET_CHUNKS = 'packages/app/dist/widget'
const WIDGET_LOADER_SUFFIX = '.global.js'
const WIDGET_ENTRY = /["'`]widget\/([\w.-]+\.js)["'`]/
const WIDGET_MOUNT_CHUNK = /^mount-impl-[\w.-]*\.js$/
const STATIC_IMPORT = /(?:import|export)\s*(?:[\w${}\s,*]*?from\s*)?["'`]\.\/([\w.-]+\.js)["'`]/g
const DYNAMIC_IMPORT = /import\(\s*["'`]\.\/([\w.-]+\.js)["'`]\s*\)/g

const SITE_WORKER_CONFIG = 'dist/server/wrangler.json'
const SITE_WORKER_CONFIG_FROM_ROOT = `apps/site/${SITE_WORKER_CONFIG}`
export const WORKER_NAME = 'conciv.dev worker (apps/site)'
export const WORKER_LIMIT_KIB = 64 * 1024

type WorkerReport = {size: PackageSize; chunks: {file: string; raw: number}[]}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function publishedPackages(root: string): {name: string; dir: string}[] {
  return PACKAGE_DIRECTORIES.flatMap((group) => {
    const groupPath = join(root, group)
    if (!existsSync(groupPath)) return []
    return readdirSync(groupPath, {withFileTypes: true})
      .filter((entry) => entry.isDirectory() && existsSync(join(groupPath, entry.name, 'package.json')))
      .flatMap((entry) => {
        const dir = join(groupPath, entry.name)
        const manifest: unknown = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
        if (!isRecord(manifest) || manifest.private === true || typeof manifest.name !== 'string') return []
        return [{name: manifest.name, dir}]
      })
  })
}

function distFiles(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, {withFileTypes: true}).flatMap((entry) => {
    if (entry.isDirectory()) return distFiles(join(dir, entry.name))
    if (BUNDLED_EXTENSIONS.some((extension) => entry.name.endsWith(extension))) return [join(dir, entry.name)]
    return []
  })
}

function sizeOfFiles(name: string, files: string[]): PackageSize {
  const contents = files.map((file) => readFileSync(file))
  return {
    name,
    raw: contents.reduce((total, content) => total + content.byteLength, 0),
    gzip: contents.reduce((total, content) => total + gzipSync(content).byteLength, 0),
    files: files.length,
  }
}

export function measureSizes(root: string): PackageSize[] {
  const widget = widgetReport(root)
  const packages = publishedPackages(root)
    .map(({name, dir}) =>
      sizeOfFiles(
        name,
        distFiles(join(dir, 'dist')).filter((file) => !widget.unreached.has(file)),
      ),
    )
    .filter((size) => size.files > 0)
  return [...widget.sizes, ...packages.toSorted((a, b) => a.name.localeCompare(b.name))]
}

function loaderEntry(file: string): string | undefined {
  return WIDGET_ENTRY.exec(readFileSync(file, 'utf8'))?.[1]
}

function widgetEntries(distDir: string): string[] {
  return readdirSync(distDir)
    .filter((name) => name.endsWith(WIDGET_LOADER_SUFFIX))
    .flatMap((name) => {
      const entry = loaderEntry(join(distDir, name))
      return entry === undefined ? [] : [entry]
    })
}

function widgetReport(root: string): {sizes: PackageSize[]; unreached: Set<string>} {
  const loaderPath = join(root, WIDGET_LOADER)
  const chunkDir = join(root, WIDGET_CHUNKS)
  if (!existsSync(loaderPath) || !existsSync(chunkDir)) return {sizes: [], unreached: new Set()}
  const chunks = readdirSync(chunkDir).filter((name) => name.endsWith('.js'))
  const emitted = new Set(chunks)
  const entry = loaderEntry(loaderPath)
  if (entry === undefined || !emitted.has(entry)) {
    throw bundleSizeErrors.WIDGET_ENTRY_MISSING({loader: WIDGET_LOADER, entry: entry ?? 'none'})
  }
  const entered = importClosure(chunkDir, emitted, [entry], [STATIC_IMPORT])
  const mounted = [...entered]
    .flatMap((name) => referencedChunks(chunkDir, name, [DYNAMIC_IMPORT]))
    .filter((name) => WIDGET_MOUNT_CHUNK.test(name))
  const firstLoad = importClosure(chunkDir, emitted, [entry, ...mounted], [STATIC_IMPORT])
  const reached = importClosure(chunkDir, emitted, widgetEntries(join(root, WIDGET_DIST)), [
    STATIC_IMPORT,
    DYNAMIC_IMPORT,
  ])
  const eager = chunks.filter((name) => firstLoad.has(name))
  const lazy = chunks.filter((name) => reached.has(name) && !firstLoad.has(name))
  return {
    sizes: [
      sizeOfFiles(`widget first load (${WIDGET_LOADER})`, [loaderPath, ...eager.map((name) => join(chunkDir, name))]),
      sizeOfFiles(
        `widget lazy chunks (${WIDGET_CHUNKS})`,
        lazy.map((name) => join(chunkDir, name)),
      ),
    ],
    unreached: new Set(chunks.filter((name) => !reached.has(name)).map((name) => join(chunkDir, name))),
  }
}

function referencedChunks(chunkDir: string, name: string, patterns: RegExp[]): string[] {
  const text = readFileSync(join(chunkDir, name), 'utf8')
  return patterns.flatMap((pattern) =>
    [...text.matchAll(pattern)].flatMap((match) => (match[1] === undefined ? [] : [match[1]])),
  )
}

function importClosure(chunkDir: string, emitted: Set<string>, roots: string[], patterns: RegExp[]): Set<string> {
  const seen = new Set<string>()
  const pending = [...roots]
  while (pending.length > 0) {
    const name = pending.pop()
    if (name === undefined || seen.has(name) || !emitted.has(name)) continue
    seen.add(name)
    pending.push(...referencedChunks(chunkDir, name, patterns))
  }
  return seen
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export function parseSizes(raw: string): PackageSize[] {
  const parsed = parseJson(raw)
  if (!Array.isArray(parsed)) return []
  return parsed.filter(isRecord).flatMap((entry) => {
    if (typeof entry.name !== 'string') return []
    return [
      {
        name: entry.name,
        raw: typeof entry.raw === 'number' ? entry.raw : 0,
        gzip: typeof entry.gzip === 'number' ? entry.gzip : 0,
        files: typeof entry.files === 'number' ? entry.files : 0,
      },
    ]
  })
}

const KIB_TOTALS = /^Total Upload:\s*(\d+(?:\.\d+)?)\s*KiB\s*\/\s*gzip:\s*(\d+(?:\.\d+)?)\s*KiB/gm
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g')

export function parseWorkerSize(wranglerOutput: string): {raw: number; gzip: number} {
  const matches = [...wranglerOutput.replace(ANSI, '').matchAll(KIB_TOTALS)]
  if (matches.length !== 1) {
    throw bundleSizeErrors.WORKER_SIZE_LINE_COUNT({found: matches.length})
  }
  const raw = Number(matches[0]?.[1])
  const gzip = Number(matches[0]?.[2])
  if (!Number.isFinite(raw) || !Number.isFinite(gzip)) {
    throw bundleSizeErrors.WORKER_SIZE_UNREADABLE()
  }
  return {raw: Math.round(raw * 1024), gzip: Math.round(gzip * 1024)}
}

export function workerIsOverBudget(report: WorkerReport, limitKib: number): boolean {
  return report.size.raw > limitKib * 1024
}

export function workerIsBuilt(root: string): boolean {
  return existsSync(join(root, SITE_WORKER_CONFIG_FROM_ROOT))
}

export function measureWorker(root: string): WorkerReport {
  if (!workerIsBuilt(root)) {
    throw bundleSizeErrors.WORKER_NOT_BUILT({config: SITE_WORKER_CONFIG_FROM_ROOT})
  }
  const outputDirectory = mkdtempSync(join(tmpdir(), 'conciv-worker-size-'))
  try {
    const output = execFileSync(
      'pnpm',
      [
        '--filter',
        'site',
        'exec',
        'wrangler',
        'deploy',
        '--dry-run',
        '--config',
        SITE_WORKER_CONFIG,
        '--outdir',
        outputDirectory,
      ],
      {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        maxBuffer: 64 * 1024 * 1024,
        env: {...process.env, FORCE_COLOR: '0', NO_COLOR: '1'},
      },
    )
    const {raw, gzip} = parseWorkerSize(output)
    const chunks = distFiles(outputDirectory)
      .map((file) => ({file: relative(outputDirectory, file), raw: statSync(file).size}))
      .toSorted((a, b) => b.raw - a.raw)
    return {size: {name: WORKER_NAME, raw, gzip, files: chunks.length}, chunks}
  } finally {
    rmSync(outputDirectory, {recursive: true, force: true})
  }
}

export function formatWorkerOverBudget(report: WorkerReport, limitKib: number): string {
  const rawKib = report.size.raw / 1024
  const over = (rawKib - limitKib).toFixed(1)
  const lines = report.chunks
    .slice(0, 10)
    .map((chunk) => `  ${(chunk.raw / 1024).toFixed(1).padStart(8)} KiB  ${chunk.file}`)
  return [
    `${WORKER_NAME} uploads ${rawKib.toFixed(1)} KiB uncompressed (gzip ${(report.size.gzip / 1024).toFixed(1)} KiB), over Cloudflare's ${limitKib} KiB Worker size limit by ${over} KiB. The site will not deploy.`,
    'Largest worker chunks (uncompressed):',
    ...lines,
    'Fix: keep client-only libraries out of the server bundle. See trimServerBundle in apps/site/vite.config.ts.',
  ].join('\n')
}

function kb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} kB`
}

function delta(current: number, base: number | undefined): string {
  if (base === undefined || base === 0) return base === undefined ? 'new' : ''
  const diff = current - base
  if (diff === 0) return '='
  const sign = diff > 0 ? '+' : '−'
  const pct = ((Math.abs(diff) / base) * 100).toFixed(1)
  return `${sign}${kb(Math.abs(diff))} (${sign}${pct}%)`
}

export function renderSizes(current: PackageSize[], baseline: PackageSize[] | null): string {
  const baseByName = new Map((baseline ?? []).map((size) => [size.name, size]))
  const rows = current.map((size) => {
    const base = baseByName.get(size.name)
    const change = baseline === null ? '' : delta(size.gzip, base?.gzip)
    return `| ${size.name} | ${kb(size.gzip)} | ${change} | ${kb(size.raw)} | ${size.files} |`
  })
  const totalGzip = current.reduce((total, size) => total + size.gzip, 0)
  const baseTotal = baseline === null ? undefined : baseline.reduce((total, size) => total + size.gzip, 0) || undefined
  const totalChange = baseline === null ? '' : ` (${delta(totalGzip, baseTotal)} vs main)`
  const lines = [
    '## Bundle size',
    '',
    `**${kb(totalGzip)} gzip total**${totalChange}`,
    '',
    '| Package | Gzip | Δ vs main | Raw | Files |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
  ]
  return `${lines.join('\n')}\n`
}
