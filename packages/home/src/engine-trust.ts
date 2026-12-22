import {createHash, randomBytes} from 'node:crypto'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {join} from 'node:path'
import {z} from 'zod'
import {Effect, FileSystem} from 'effect'
import {evlogLoggerLayer} from '@internal/log'
import {engineErrors, causeFrom} from '@conciv/errors'
import {ensureStateDirectory, savePrivateFile} from './state-dir.js'

export const TRUSTED_BROWSERS_FILE = 'trusted-browsers.json'

const TrustedBrowserSchema = z.object({
  id: z.string().min(1),
  hash: z.string().min(1),
  browser: z.string(),
  origin: z.string(),
  grantedAt: z.number(),
})

const TrustFileSchema = z.object({browsers: z.array(TrustedBrowserSchema)})

export type TrustedBrowser = z.infer<typeof TrustedBrowserSchema>

export type BrowserRequester = {browser: string; origin: string}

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

export function parseTrustedBrowsers(raw: string): TrustedBrowser[] {
  return TrustFileSchema.parse(JSON.parse(raw)).browsers
}

export function readTrustedBrowsers(stateDir: string): Promise<TrustedBrowser[]> {
  return Effect.runPromise(
    trustedBrowserEntries(stateDir).pipe(Effect.provide([NodeFileSystem.layer, evlogLoggerLayer()])),
  )
}

const persistBrowsers = Effect.fn('core.home.persistBrowsers')(function* (
  stateDir: string,
  browsers: readonly TrustedBrowser[],
) {
  yield* ensureStateDirectory(stateDir)
  yield* savePrivateFile(trustFile(stateDir), JSON.stringify({browsers}, null, 2) + '\n')
})

export function writeTrustedBrowsers(stateDir: string, browsers: readonly TrustedBrowser[]): Promise<void> {
  return Effect.runPromise(
    persistBrowsers(stateDir, browsers).pipe(Effect.provide([NodeFileSystem.layer, evlogLoggerLayer()])),
  )
}

export const trustedBrowserEntries = Effect.fn('core.home.trustedBrowserEntries')(function* (stateDir: string) {
  const fs = yield* FileSystem.FileSystem
  const file = trustFile(stateDir)
  const raw = yield* fs.readFileString(file).pipe(
    Effect.catchIf(
      (error) => error.reason._tag === 'NotFound',
      () => Effect.succeed(null),
    ),
    Effect.mapError((cause) => {
      const reason = cause.cause instanceof Error ? cause.cause.message : cause.reason._tag
      const message = reason.includes(file) ? reason : `Could not read ${file}. ${reason}`
      return engineErrors.TRUST_READ_FAILED({message, ...causeFrom(cause)})
    }),
  )
  if (raw === null) return []
  return yield* Effect.try({
    try: () => parseTrustedBrowsers(raw),
    catch: (cause) =>
      engineErrors.TRUST_READ_FAILED({
        message: `The trusted browser list in ${file} is invalid.`,
        ...causeFrom(cause),
      }),
  })
})

export const grantBrowser = Effect.fn('core.home.grantBrowser')(function* (
  stateDir: string,
  {requester, grantedAt}: {requester: BrowserRequester; grantedAt: number},
) {
  const token = yield* Effect.try({
    try: () => randomBytes(32).toString('base64url'),
    catch: (cause) => engineErrors.BROWSER_GRANT_FAILED(causeFrom(cause)),
  })
  const hash = tokenHash(token)
  const browsers = yield* trustedBrowserEntries(stateDir)
  browsers.push({id: browserId(token), hash, browser: requester.browser, origin: requester.origin, grantedAt})
  yield* persistBrowsers(stateDir, browsers)
  return token
})

export function isTrustedBrowser(stateDir: string, token: string): Promise<boolean> {
  const hash = tokenHash(token)
  return readTrustedBrowsers(stateDir).then((entries) => entries.some((entry) => entry.hash === hash))
}

const revoke = Effect.fn('core.home.revokeBrowsers')(function* (stateDir: string, which: {id: string} | 'all') {
  const browsers = yield* trustedBrowserEntries(stateDir)
  const revoked = which === 'all' ? browsers : browsers.filter((entry) => entry.id === which.id)
  if (revoked.length !== 0)
    yield* persistBrowsers(
      stateDir,
      browsers.filter((entry) => !revoked.includes(entry)),
    )
  return revoked
})

export function revokeBrowsers(stateDir: string, which: {id: string} | 'all'): Promise<TrustedBrowser[]> {
  return Effect.runPromise(revoke(stateDir, which).pipe(Effect.provide([NodeFileSystem.layer, evlogLoggerLayer()])))
}
