import {createHash, randomBytes} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {z} from 'zod'
import {takeMigrationLock} from './migration-lock.js'
import {writePrivateFile} from './private-file.js'
import {createConcivStateDir} from './state-dir.js'

export const TRUSTED_BROWSERS_FILE = 'trusted-browsers.json'

const TRUSTED_BROWSERS_LOCK_FILE = 'trusted-browsers.lock'

const TrustedBrowserSchema = z.object({
  id: z.string().min(1),
  hash: z.string().min(1),
  browser: z.string(),
  origin: z.string(),
  grantedAt: z.number(),
  expiresAt: z.number().nullable().default(null),
})

const TrustFileSchema = z.object({browsers: z.array(TrustedBrowserSchema)})

export type TrustedBrowser = z.infer<typeof TrustedBrowserSchema>

export type BrowserRequester = {browser: string; origin: string}

export type BrowserGrant = {browser: string; origin: string; grantedAt: number; ttlMs?: number}

export type GrantedBrowser = {token: string; id: string; expiresAt: number | null}

type TrustChange<T> = {browsers: readonly TrustedBrowser[]; answer: T}

function trustFile(stateDir: string): string {
  return join(stateDir, TRUSTED_BROWSERS_FILE)
}

export function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function browserId(token: string): string {
  return tokenHash(token).slice(0, 8)
}

export function isMissingFile(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'
}

async function readText(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (isMissingFile(error)) return null
    throw error
  }
}

export function parseTrustedBrowsers(raw: string): TrustedBrowser[] {
  return TrustFileSchema.parse(JSON.parse(raw)).browsers
}

export function browserTrustLives(entry: TrustedBrowser, at: number): boolean {
  return entry.expiresAt === null || at < entry.expiresAt
}

async function storedBrowsers(stateDir: string): Promise<TrustedBrowser[]> {
  const raw = await readText(trustFile(stateDir))
  if (raw === null) return []
  return parseTrustedBrowsers(raw)
}

export async function readTrustedBrowsers(stateDir: string): Promise<TrustedBrowser[]> {
  const at = Date.now()
  return (await storedBrowsers(stateDir)).filter((entry) => browserTrustLives(entry, at))
}

async function writeTrustedBrowsers(stateDir: string, browsers: readonly TrustedBrowser[]): Promise<void> {
  await writePrivateFile(trustFile(stateDir), `${JSON.stringify({browsers}, null, 2)}\n`)
}

async function changeTrustedBrowsers<T>(
  stateDir: string,
  change: (browsers: readonly TrustedBrowser[]) => TrustChange<T>,
): Promise<T> {
  await createConcivStateDir(stateDir)
  const lock = takeMigrationLock(join(stateDir, TRUSTED_BROWSERS_LOCK_FILE))
  try {
    const stored = await storedBrowsers(stateDir)
    const at = Date.now()
    const browsers = stored.filter((entry) => browserTrustLives(entry, at))
    const changed = change(browsers)
    if (changed.browsers !== browsers || changed.browsers.length !== stored.length)
      await writeTrustedBrowsers(stateDir, changed.browsers)
    return changed.answer
  } finally {
    lock.close()
  }
}

export async function grantBrowser(stateDir: string, grant: BrowserGrant): Promise<GrantedBrowser> {
  const token = randomBytes(32).toString('base64url')
  const expiresAt = grant.ttlMs === undefined ? null : grant.grantedAt + grant.ttlMs
  const row = {
    id: browserId(token),
    hash: tokenHash(token),
    browser: grant.browser,
    origin: grant.origin,
    grantedAt: grant.grantedAt,
    expiresAt,
  }
  return changeTrustedBrowsers(stateDir, (browsers) => ({
    browsers: [...browsers, row],
    answer: {token, id: row.id, expiresAt},
  }))
}

export async function isTrustedBrowser(stateDir: string, token: string): Promise<boolean> {
  const hash = tokenHash(token)
  return (await readTrustedBrowsers(stateDir)).some((entry) => entry.hash === hash)
}

export async function revokeBrowsers(stateDir: string, which: {id: string} | 'all'): Promise<TrustedBrowser[]> {
  return changeTrustedBrowsers(stateDir, (browsers) => {
    const revoked = which === 'all' ? [...browsers] : browsers.filter((entry) => entry.id === which.id)
    if (revoked.length === 0) return {browsers, answer: revoked}
    return {browsers: browsers.filter((entry) => !revoked.includes(entry)), answer: revoked}
  })
}
