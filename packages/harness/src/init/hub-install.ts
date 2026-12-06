import {execFile} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {lstat, mkdir, mkdtemp, readFile, readdir, readlink, rename, rm, symlink} from 'node:fs/promises'
import {basename, join} from 'node:path'
import {valid} from 'semver'
import {z} from 'zod'

const HUB_DIR = 'hub'
const CURRENT = 'current'
const CLI_PACKAGE = '@conciv/cli'
const VIEW_TIMEOUT_MS = 30_000
const INSTALL_TIMEOUT_MS = 180_000
const LEFTOVER = /^\.(staging|current)-/

const VersionSchema = z
  .string()
  .trim()
  .refine((text) => valid(text) !== null)

const CliManifestSchema = z.object({bin: z.object({conciv: z.string()})})

export type HubUpdate = {ok: true} | {ok: false; message: string}

type NpmOutcome = {ok: true; stdout: string} | {ok: false; message: string}

export async function installedHubBin(home: string): Promise<string | null> {
  const root = cliRoot(join(home, HUB_DIR, CURRENT))
  const manifest = CliManifestSchema.safeParse(await readJson(join(root, 'package.json')))
  return manifest.success ? join(root, manifest.data.bin.conciv) : null
}

export async function updateHub(home: string, env: NodeJS.ProcessEnv | undefined): Promise<HubUpdate> {
  if (process.platform === 'win32') return {ok: true}
  const hub = join(home, HUB_DIR)
  try {
    await sweepLeftovers(hub)
    return await installNewest(hub, env)
  } catch (error) {
    return {ok: false, message: error instanceof Error ? error.message : String(error)}
  }
}

async function installNewest(hub: string, env: NodeJS.ProcessEnv | undefined): Promise<HubUpdate> {
  const latest = await npm(['view', `${CLI_PACKAGE}@latest`, 'version'], VIEW_TIMEOUT_MS, env)
  if (!latest.ok) return {ok: false, message: `npm could not read the newest ${CLI_PACKAGE}: ${latest.message}`}
  const version = VersionSchema.safeParse(latest.stdout)
  if (!version.success) return {ok: false, message: `npm named no version of ${CLI_PACKAGE}: ${latest.stdout.trim()}`}
  const previous = await currentVersion(hub)
  if (version.data === previous) return {ok: true}
  const placed = await place(hub, version.data, env)
  if (!placed.ok) return placed
  const link = join(hub, `.${CURRENT}-${randomUUID()}`)
  await symlink(version.data, link)
  await rename(link, join(hub, CURRENT))
  await prune(hub, [version.data, previous])
  return {ok: true}
}

async function place(hub: string, version: string, env: NodeJS.ProcessEnv | undefined): Promise<HubUpdate> {
  const target = join(hub, version)
  if (await installedAt(target)) return {ok: true}
  await mkdir(hub, {recursive: true})
  const staging = await mkdtemp(join(hub, '.staging-'))
  try {
    const installed = await npm(
      ['install', '--prefix', staging, '--no-audit', '--no-fund', `${CLI_PACKAGE}@${version}`],
      INSTALL_TIMEOUT_MS,
      env,
    )
    if (!installed.ok)
      return {ok: false, message: `npm could not install ${CLI_PACKAGE}@${version}: ${installed.message}`}
    const moved = await rename(staging, target).then(
      () => true,
      () => false,
    )
    if (moved || (await installedAt(target))) return {ok: true}
    return {ok: false, message: `conciv could not move ${CLI_PACKAGE}@${version} into ${target}`}
  } finally {
    await rm(staging, {recursive: true, force: true})
  }
}

async function prune(hub: string, keep: Array<string | null>): Promise<void> {
  const stale = (await readdir(hub)).filter((name) => !name.startsWith('.') && name !== CURRENT && !keep.includes(name))
  await Promise.allSettled(stale.map((name) => rm(join(hub, name), {recursive: true, force: true})))
}

async function sweepLeftovers(hub: string): Promise<void> {
  const cutoff = Date.now() - INSTALL_TIMEOUT_MS
  const leftovers = (await readdir(hub).catch((): string[] => [])).filter((name) => LEFTOVER.test(name))
  await Promise.allSettled(
    leftovers.map(async (name) => {
      if ((await lstat(join(hub, name))).mtimeMs < cutoff) await rm(join(hub, name), {recursive: true, force: true})
    }),
  )
}

async function currentVersion(hub: string): Promise<string | null> {
  return readlink(join(hub, CURRENT)).then(
    (target) => valid(basename(target)),
    () => null,
  )
}

async function installedAt(folder: string): Promise<boolean> {
  return CliManifestSchema.safeParse(await readJson(join(cliRoot(folder), 'package.json'))).success
}

function cliRoot(folder: string): string {
  return join(folder, 'node_modules', CLI_PACKAGE)
}

async function readJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

function npm(args: string[], timeout: number, env: NodeJS.ProcessEnv | undefined): Promise<NpmOutcome> {
  return new Promise((resolve) => {
    execFile('npm', args, {timeout, killSignal: 'SIGKILL', env}, (error, stdout, stderr) => {
      if (error === null) return resolve({ok: true, stdout})
      resolve({ok: false, message: stderr.trim() || error.message})
    })
  })
}
