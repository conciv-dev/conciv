import {chmod, writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {z} from 'zod'
import {argument, command, description, name, option, route, schema, toggle} from '@bomb.sh/router'
import {log} from '@clack/prompts'
import {engineTokenStorageKey, makeRpcClient} from '@conciv/client'
import {openBrowser} from '@internal/open-browser'
import {readTrustedBrowsers, revokeBrowsers} from '@conciv/home/engine-trust'
import {envelopeFlag, type CliOutcome} from './envelope.js'
import {discoveredEngine, localAddress} from './engine-origin.js'
import {engineAnswer} from './request.js'
import {handler} from './router/handler.js'
import {cliErrors} from '@conciv/errors'
import {magicLinkUrl} from '@conciv/protocol/magic-link'
import {GRANT_LABEL_MAX_LENGTH, GRANT_TTL_MAX_MS, PageUrlSchema} from '@conciv/protocol/schema/browser-grant'

const DEFAULT_GRANT_LABEL = 'granted by conciv auth grant'

const TTL_PATTERN = /^(\d+)(ms|s|m|h|d)$/

const TTL_UNIT_MS: Record<string, number> = {ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000}

function ttlMilliseconds(value: string): number {
  const match = TTL_PATTERN.exec(value)
  return Number(match?.[1]) * (TTL_UNIT_MS[match?.[2] ?? ''] ?? 0)
}

const GrantTtlSchema = z
  .string()
  .regex(TTL_PATTERN, 'expected a duration like 90s, 30m, 2h or 7d')
  .transform(ttlMilliseconds)
  .pipe(z.number().int().positive().max(GRANT_TTL_MAX_MS))
  .optional()

const GRANT_FILE_MODE = 0o600

async function writeGrantFile(path: string, token: string): Promise<void> {
  await writeFile(path, token, {mode: GRANT_FILE_MODE})
  await chmod(path, GRANT_FILE_MODE)
}

type GrantOptions = {url: string; label: string; ttl?: number; out?: string; cwd: string}

type RevokeOptions = {id?: string; all: boolean; cwd: string}

type LinkOptions = {url: string; open: boolean; cwd: string}

async function recordedEngine(cwd: string): Promise<NonNullable<Awaited<ReturnType<typeof discoveredEngine>>>> {
  const engine = await discoveredEngine(cwd)
  if (engine === undefined) {
    throw cliErrors.NO_ENGINE_STATE()
  }
  return engine
}

async function ownerAddress(cwd: string): Promise<{origin: string; token: string}> {
  const address = await localAddress(cwd, process.env)
  if (address === undefined) {
    throw cliErrors.NO_ENGINE_STATE()
  }
  if (address.token === undefined) {
    throw cliErrors.NO_ENGINE_TOKEN()
  }
  return {origin: address.origin, token: address.token}
}

async function openLink(url: string): Promise<boolean> {
  const failure = await openBrowser(url, process.env).then(
    () => null,
    (error: unknown) => (error instanceof Error ? error.message : 'the browser command gave no reason'),
  )
  if (failure === null) return true
  log.warn(`conciv could not open the link in a browser: ${failure}`, {output: process.stderr})
  log.message(
    [
      'The link is printed on stdout and still valid; open it yourself, or set BROWSER to a browser to open it in, or to a .mjs script that is run with the link.',
    ],
    {
      output: process.stderr,
      spacing: 0,
    },
  )
  return false
}

export async function runLink(options: LinkOptions): Promise<CliOutcome> {
  const {origin, token} = await ownerAddress(options.cwd)
  const issued = await engineAnswer(origin, makeRpcClient(origin, {token}).auth.issueCode())
  const link = magicLinkUrl(options.url, issued.code)
  const opened = options.open ? await openLink(link) : true
  return {report: 'json', data: {link, expiresAt: issued.expiresAt}, code: opened ? 0 : 1}
}

async function runGrant(options: GrantOptions): Promise<CliOutcome> {
  const {origin, token} = await ownerAddress(options.cwd)
  const granted = await engineAnswer(
    origin,
    makeRpcClient(origin, {token}).auth.grantBrowser({
      label: options.label,
      origin: options.url,
      ttlMs: options.ttl,
    }),
  )
  const named = {id: granted.id, expiresAt: granted.expiresAt, storageKey: engineTokenStorageKey(origin)}
  if (options.out === undefined) return {report: 'json', data: {token: granted.token, ...named}}
  const path = resolve(options.cwd, options.out)
  await writeGrantFile(path, granted.token)
  return {report: 'json', data: {...named, path}}
}

export async function runRevoke(options: RevokeOptions): Promise<CliOutcome> {
  const engine = await recordedEngine(options.cwd)
  if (options.all) return {report: 'json', data: {revoked: await revokeBrowsers(engine.stateDir, 'all'), trusted: []}}
  if (options.id === undefined)
    return {report: 'json', data: {revoked: [], trusted: await readTrustedBrowsers(engine.stateDir)}}
  const revoked = await revokeBrowsers(engine.stateDir, {id: options.id})
  if (revoked.length === 0) {
    throw cliErrors.NO_TRUSTED_BROWSER({id: options.id})
  }
  return {report: 'json', data: {revoked, trusted: await readTrustedBrowsers(engine.stateDir)}}
}

const revokeCommand = handler(
  command(
    name('revoke'),
    description('Stop trusting a browser that logged in to the conciv engine.'),
    argument(name('id'), description('the browser id to revoke; omit it to list them'), schema(z.string().optional())),
    toggle(name('all'), description('revoke every trusted browser')),
    envelopeFlag,
  ),
  (model) => runRevoke({...model, cwd: process.cwd()}),
)

const linkCommand = handler(
  command(
    name('link'),
    description('Print a one-time login link for a page served with the conciv dev server.'),
    argument(
      name('url'),
      description('the page URL to log in, for example http://localhost:3001/'),
      schema(PageUrlSchema),
    ),
    toggle(name('open'), description('also open the link in your default browser, or in the command $BROWSER names')),
    envelopeFlag,
  ),
  (model) => runLink({...model, cwd: process.cwd()}),
)

const grantCommand = handler(
  command(
    name('grant'),
    description('Grant a reusable browser token to a scripted browser or a CI run, with no login code.'),
    argument(
      name('url'),
      description('the page URL the grant is for, for example http://localhost:3001/'),
      schema(PageUrlSchema),
    ),
    option(
      name('label'),
      description('who the grant is for, as `conciv auth revoke` lists it'),
      schema(z.string().min(1).max(GRANT_LABEL_MAX_LENGTH).default(DEFAULT_GRANT_LABEL)),
    ),
    option(
      name('ttl'),
      description('how long the grant lives, for example 30m, 2h or 7d; one hour by default'),
      schema(GrantTtlSchema),
    ),
    option(
      name('out'),
      description('write the token to this file, readable by its owner alone, instead of printing it'),
      schema(z.string().min(1).optional()),
    ),
    envelopeFlag,
  ),
  (model) => runGrant({...model, cwd: process.cwd()}),
)

export const authRoute = route(
  name('auth'),
  description('Manage the browsers trusted by the conciv engine.'),
  envelopeFlag,
  revokeCommand,
  linkCommand,
  grantCommand,
)
