import {createHash, randomBytes} from 'node:crypto'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {join} from 'node:path'
import {z} from 'zod'
import {Effect, FileSystem} from 'effect'
import {evlogLoggerLayer} from '@internal/log'
import {engineErrors, engineRuntimeErrors, causeFrom} from '@conciv/errors'
import {takeMigrationLock} from './migration-lock.js'
import {ensureStateDirectory, savePrivateFile} from './state-dir.js'

export const TRUSTED_BROWSERS_FILE = 'trusted-browsers.json'

const TRUSTED_BROWSERS_LOCK_FILE = 'trusted-browsers.lock'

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

const changeTrustedBrowsers = Effect.fnUntraced(function* <T>(
  stateDir: string,
  change: (browsers: readonly TrustedBrowser[]) => TrustChange<T>,
) {
  yield* ensureStateDirectory(stateDir)
  const lockFile = join(stateDir, TRUSTED_BROWSERS_LOCK_FILE)
  return yield* Effect.acquireUseRelease(
    Effect.try({
      try: () => takeMigrationLock(lockFile),
      catch: (cause) => engineRuntimeErrors.MIGRATION_LOCK_HELD({lockFile, ...causeFrom(cause)}),
    }),
    () =>
      Effect.gen(function* () {
        const browsers = yield* trustedBrowserEntries(stateDir)
        const changed = change(browsers)
        if (changed.browsers !== browsers) yield* persistBrowsers(stateDir, changed.browsers)
        return changed.answer
      }),
    (lock) => Effect.sync(() => lock.close()),
  )
}, Effect.withSpan('core.home.changeTrustedBrowsers'))

export const grantBrowser = Effect.fn('core.home.grantBrowser')(function* (
  stateDir: string,
  {requester, grantedAt}: {requester: BrowserRequester; grantedAt: number},
) {
  const token = yield* Effect.try({
    try: () => randomBytes(32).toString('base64url'),
    catch: (cause) => engineErrors.BROWSER_GRANT_FAILED(causeFrom(cause)),
  })
  return yield* changeTrustedBrowsers(stateDir, (browsers) => ({
    browsers: [
      ...browsers,
      {id: browserId(token), hash: tokenHash(token), browser: requester.browser, origin: requester.origin, grantedAt},
    ],
    answer: token,
  }))
})

export function isTrustedBrowser(stateDir: string, token: string): Promise<boolean> {
  const hash = tokenHash(token)
  return readTrustedBrowsers(stateDir).then((entries) => entries.some((entry) => entry.hash === hash))
}

const revoke = Effect.fn('core.home.revokeBrowsers')(function* (stateDir: string, which: {id: string} | 'all') {
  return yield* changeTrustedBrowsers(stateDir, (browsers) => {
    const revoked = which === 'all' ? [...browsers] : browsers.filter((entry) => entry.id === which.id)
    if (revoked.length === 0) return {browsers, answer: revoked}
    return {browsers: browsers.filter((entry) => !revoked.includes(entry)), answer: revoked}
  })
})

export function revokeBrowsers(stateDir: string, which: {id: string} | 'all'): Promise<TrustedBrowser[]> {
  return Effect.runPromise(revoke(stateDir, which).pipe(Effect.provide([NodeFileSystem.layer, evlogLoggerLayer()])))
}
