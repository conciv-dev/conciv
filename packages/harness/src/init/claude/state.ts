import {Effect, FileSystem} from 'effect'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {join, relative} from 'node:path'
import {z} from 'zod'
import type {HarnessConnectFile} from '@conciv/types/harness-types'
import {parseJsonOrNull} from '../json.js'
import {CLAUDE_CONNECT_MARKETPLACE, CLAUDE_CONNECT_PLUGIN} from './names.js'
import {inside, sameCwd} from '../paths.js'
import {claudeConnectDir, CLAUDE_CONNECT_INSTALL_TARGET, CLAUDE_CONNECT_PLUGIN_VERSION} from './files.js'

const InstalledPluginsSchema = z.object({
  plugins: z.record(
    z.string(),
    z.array(z.object({scope: z.string(), installPath: z.string(), projectPath: z.string().optional()})),
  ),
})

const KnownMarketplacesSchema = z.record(z.string(), z.unknown())
const MarketplaceEntrySchema = z.object({installLocation: z.string()})

export type ClaudeInstallRecord = z.infer<typeof InstalledPluginsSchema>['plugins'][string][number]

export type ClaudeConnectInstallState = {
  configDir: string
  stateDir: string
  root: string
  files: HarnessConnectFile[]
}

export function claudeConfigDir(opts: {home: string; override: string | undefined}): string {
  const override = opts.override
  if (override !== undefined && override.length > 0) return override
  return join(opts.home, '.claude')
}

export function claudePluginCacheDir(configDir: string): string {
  return join(
    configDir,
    'plugins',
    'cache',
    CLAUDE_CONNECT_MARKETPLACE,
    CLAUDE_CONNECT_PLUGIN,
    CLAUDE_CONNECT_PLUGIN_VERSION,
  )
}

export const claudeInstallRecords = Effect.fn('core.harness.claudeInstallRecords')(function* (configDir: string) {
  const parsed = InstalledPluginsSchema.safeParse(
    yield* readJsonFile(join(configDir, 'plugins', 'installed_plugins.json')),
  )
  if (!parsed.success) return []
  return parsed.data.plugins[CLAUDE_CONNECT_INSTALL_TARGET] ?? []
})

const servesProject = Effect.fn('core.harness.servesProject')(function* (state: ClaudeConnectInstallState) {
  const checks = yield* Effect.all([marketplaceRegistered(state), installRecorded(state), cachedCopyMatches(state)], {
    concurrency: 3,
  })
  return checks.every(Boolean)
})

function readTextOrNull(path: string) {
  return Effect.flatMap(FileSystem.FileSystem, (fs) =>
    fs.readFileString(path).pipe(Effect.catch(() => Effect.succeed(null))),
  )
}

const readJsonFile = Effect.fn('core.harness.readJsonFile')(function* (path: string) {
  const raw = yield* readTextOrNull(path)
  return raw === null ? null : parseJsonOrNull(raw)
})

function recordCoversProject(record: ClaudeInstallRecord, state: ClaudeConnectInstallState): boolean {
  if (record.scope !== 'local') return false
  if (record.projectPath === undefined) return false
  return sameCwd(record.projectPath, state.root) && sameCwd(record.installPath, claudePluginCacheDir(state.configDir))
}

const installRecorded = Effect.fn('core.harness.installRecorded')(function* (state: ClaudeConnectInstallState) {
  return (yield* claudeInstallRecords(state.configDir)).some((record) => recordCoversProject(record, state))
})

const marketplaceRegistered = Effect.fn('core.harness.marketplaceRegistered')(function* (
  state: ClaudeConnectInstallState,
) {
  const listed = KnownMarketplacesSchema.safeParse(
    yield* readJsonFile(join(state.configDir, 'plugins', 'known_marketplaces.json')),
  )
  if (!listed.success) return false
  const entry = MarketplaceEntrySchema.safeParse(listed.data[CLAUDE_CONNECT_MARKETPLACE])
  if (!entry.success) return false
  return yield* copyMatches(state, claudeConnectDir(state.stateDir), entry.data.installLocation)
})

function cachedCopyMatches(state: ClaudeConnectInstallState) {
  const pluginRoot = join(claudeConnectDir(state.stateDir), CLAUDE_CONNECT_PLUGIN)
  return copyMatches(state, pluginRoot, claudePluginCacheDir(state.configDir))
}

const copyMatches = Effect.fn('core.harness.copyMatches')(function* (
  state: ClaudeConnectInstallState,
  sourceRoot: string,
  copyRoot: string,
) {
  const owned = state.files.filter((file) => inside(sourceRoot, file.path))
  if (owned.length === 0) return false
  const copies = yield* Effect.forEach(
    owned,
    (file) => readTextOrNull(join(copyRoot, relative(sourceRoot, file.path))),
    {concurrency: 'unbounded'},
  )
  return copies.every((copy, index) => copy === owned[index]?.contents)
})

export function claudeConnectServesProject(state: ClaudeConnectInstallState) {
  return Effect.runPromise(servesProject(state).pipe(Effect.provide(NodeFileSystem.layer)))
}
