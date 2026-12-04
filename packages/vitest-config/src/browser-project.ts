import {existsSync, realpathSync} from 'node:fs'
import {readFile, glob} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {dirname, join, matchesGlob, resolve} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import type {Plugin, UserConfig} from 'vite'
import {configDefaults, type TestProjectInlineConfiguration} from 'vitest/config'
import type {BrowserCommand} from 'vitest/node'
import {playwright} from '@vitest/browser-playwright'
import {createGenerator, type UserConfig as UnoConfig} from 'unocss'
import solidPlugin from 'vite-plugin-solid'
import {z} from 'zod'

const POLL_TIMEOUT_MS = 5_000
const VIEWPORT = {width: 1280, height: 800}
const BROWSER_TESTS = ['test/e2e/**/*.e2e.test.{ts,tsx}']
const PERF_TESTS = ['test/e2e/**/*.perf.e2e.test.{ts,tsx}']
const BROWSER_SETUP = fileURLToPath(new URL('./browser-setup.ts', import.meta.url))
const UTILITY_SHEETS = ['virtual:uno.css', '/__uno.css']
const GENERATED_SHEET = '/__conciv-test-uno'
const GENERATED_SHEET_SUFFIX = '.css'
const UNO_CONFIG = 'uno.config.ts'
const PACKAGE_SOURCES = ['src/**/*.{ts,tsx}', '!src/**/*.{test,spec,stories}.*']

type BrowserName = 'chromium' | 'firefox'

const UnoConfigModuleSchema = z.object({
  default: z.custom<UnoConfig>(
    (value) => z.object({content: z.object({filesystem: z.array(z.string())})}).safeParse(value).success,
  ),
})

const ENGINE_COMMANDS = '@conciv/backend-test-utils/vitest'

type EngineCommandSet = {
  commands: Record<string, BrowserCommand<never[]>>
  close: () => Promise<void>
}

const EngineCommandsModuleSchema = z.object({
  engineCommands: z.custom<() => EngineCommandSet>((value) => typeof value === 'function'),
})

function engineCommandsFile(): string | undefined {
  try {
    return createRequire(join(process.cwd(), 'package.json')).resolve(ENGINE_COMMANDS)
  } catch {
    return undefined
  }
}

async function engineCommands(): Promise<EngineCommandSet | undefined> {
  const file = engineCommandsFile()
  if (file === undefined) return undefined
  const loaded = EngineCommandsModuleSchema.parse(await import(pathToFileURL(file).href))
  return loaded.engineCommands()
}

function failureTraceCommands() {
  const traced = new Set<string>()
  const concivTraceStart: BrowserCommand<[]> = async ({context, sessionId}) => {
    if (!traced.has(sessionId)) {
      await context.tracing.start({snapshots: true, screenshots: false})
      traced.add(sessionId)
    }
    await context.tracing.startChunk()
  }
  const concivTraceStop: BrowserCommand<[path?: string]> = async ({context, project}, path) => {
    await context.tracing.stopChunk(path === undefined ? {} : {path: resolve(project.config.root, path)})
  }
  return {concivTraceStart, concivTraceStop}
}

function closeEngines(engines: EngineCommandSet | undefined): Plugin {
  return {
    name: 'conciv:test-browser-engines',
    configureVitest({vitest}) {
      vitest.onClose(async () => engines?.close())
    },
  }
}

function isLinked(name: string, root: string): boolean {
  const link = join(root, 'node_modules', name)
  return existsSync(link) && !realpathSync(link).split('/').includes('node_modules')
}

function scannedLinkedPackages(): Plugin {
  return {
    name: 'conciv:test-scanned-linked-packages',
    enforce: 'post',
    config(config) {
      const excluded = config.optimizeDeps?.exclude
      if (excluded === undefined) return
      const kept = excluded.filter((name) => !isLinked(name, config.root ?? process.cwd()))
      excluded.splice(0, excluded.length, ...kept)
    },
  }
}

async function scannedFiles(patterns: readonly string[]): Promise<string[]> {
  const included = patterns.filter((pattern) => !pattern.startsWith('!'))
  const excluded = patterns.filter((pattern) => pattern.startsWith('!')).map((pattern) => pattern.slice(1))
  const files: string[] = []
  for await (const file of glob(included)) files.push(file)
  return [...new Set(files)].filter((file) => !excluded.some((pattern) => matchesGlob(file, pattern)))
}

function sourcePatterns(directory: string): string[] {
  return PACKAGE_SOURCES.map((pattern) =>
    pattern.startsWith('!') ? `!${join(directory, pattern.slice(1))}` : join(directory, pattern),
  )
}

async function loadUnoConfig(directory: string): Promise<UnoConfig> {
  const loaded = UnoConfigModuleSchema.parse(await import(pathToFileURL(join(directory, UNO_CONFIG)).href))
  return loaded.default
}

async function ownFilesystem(): Promise<string[]> {
  if (!existsSync(join(process.cwd(), UNO_CONFIG))) return []
  const own = await loadUnoConfig(process.cwd())
  return own.content?.filesystem ?? []
}

async function generateTestSheet(owner: string): Promise<string> {
  const config = await loadUnoConfig(owner)
  const generator = await createGenerator(config)
  const tokens = new Set<string>()
  const files = await scannedFiles([
    ...(config.content?.filesystem ?? []),
    ...(owner === process.cwd() ? [] : await ownFilesystem()),
    ...sourcePatterns(process.cwd()),
  ])
  await Promise.all(files.map(async (file) => generator.applyExtractors(await readFile(file, 'utf8'), file, tokens)))
  const {css} = await generator.generate(tokens)
  return css
}

function owningPackage(file: string): string | undefined {
  if (file.split('/').includes('node_modules')) return undefined
  const parent = dirname(file)
  if (parent === file) return undefined
  return existsSync(join(parent, 'package.json')) ? parent : owningPackage(parent)
}

function styledPackage(source: string, importer: string | undefined): string | undefined {
  if (importer === undefined || !UTILITY_SHEETS.includes(source.split('?')[0] ?? '')) return undefined
  const owner = owningPackage(importer)
  return owner !== undefined && existsSync(join(owner, UNO_CONFIG)) ? owner : undefined
}

function generatedStyles(): Plugin {
  const sheets = new Map<string, Promise<string>>()
  return {
    name: 'conciv:test-generated-styles',
    enforce: 'pre',
    resolveId: {
      order: 'pre',
      handler(source, importer) {
        if (source.startsWith(GENERATED_SHEET)) return source
        const owner = styledPackage(source, importer)
        if (owner === undefined) return null
        const query = source.includes('?') ? source.slice(source.indexOf('?')) : ''
        return `${GENERATED_SHEET}${owner}${GENERATED_SHEET_SUFFIX}${query}`
      },
    },
    load(id) {
      const path = id.split('?')[0]
      if (!path?.startsWith(GENERATED_SHEET)) return null
      const owner = path.slice(GENERATED_SHEET.length, -GENERATED_SHEET_SUFFIX.length)
      const sheet = sheets.get(owner) ?? generateTestSheet(owner)
      sheets.set(owner, sheet)
      return sheet
    },
  }
}

const NamedPluginSchema = z.object({name: z.string(), apply: z.unknown().optional()})

function hasServingPlugin(option: unknown, name: string): boolean {
  if (Array.isArray(option)) return option.some((item) => hasServingPlugin(item, name))
  const plugin = NamedPluginSchema.safeParse(option).data
  return plugin?.name === name && (plugin.apply === undefined || plugin.apply === 'serve')
}

export async function browserProjects(authorPlugins: UserConfig['plugins']): Promise<TestProjectInlineConfiguration[]> {
  const engines = await engineCommands()
  const styles = generatedStyles()
  const solid = hasServingPlugin(authorPlugins, 'solid') ? [] : [solidPlugin()]
  const project = (
    name: string,
    include: string[],
    exclude: string[],
    browsers: BrowserName[],
  ): TestProjectInlineConfiguration => ({
    extends: true,
    plugins: [styles, scannedLinkedPackages(), closeEngines(engines), ...solid],
    server: {fs: {strict: false}},
    optimizeDeps: {entries: sourcePatterns(process.cwd())},
    test: {
      name,
      include,
      exclude: [...configDefaults.exclude, ...exclude],
      setupFiles: [BROWSER_SETUP],
      provide: {
        concivPollTimeoutMs: POLL_TIMEOUT_MS,
        concivViewport: VIEWPORT,
        concivTraceFailures: process.env.CI === 'true',
      },
      browser: {
        enabled: true,
        headless: true,
        screenshotFailures: false,
        provider: playwright({contextOptions: {reducedMotion: 'reduce'}}),
        instances: browsers.map((browser) => ({browser})),
        viewport: VIEWPORT,
        commands: {...engines?.commands, ...failureTraceCommands()},
      },
    },
  })
  return [
    project('browser', BROWSER_TESTS, PERF_TESTS, ['chromium']),
    project('perf', PERF_TESTS, [], ['chromium', 'firefox']),
  ]
}
