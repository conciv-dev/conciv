import {z} from 'zod'
import {argument, command, description, name, route, schema, toggle} from '@bomb.sh/router'
import {log} from '@clack/prompts'
import {makeRpcClient} from '@conciv/client'
import {openBrowser} from '@internal/open-browser'
import {readTrustedBrowsers, revokeBrowsers} from '@conciv/home/engine-trust'
import {envelopeFlag, type CliOutcome} from './envelope.js'
import {discoveredEngine, localAddress} from './engine-origin.js'
import {engineAnswer} from './request.js'
import {handler} from './router/handler.js'
import {cliErrors} from '@conciv/errors'
import {magicLinkUrl} from '@conciv/protocol/magic-link'

const PageUrlSchema = z
  .string()
  .refine((value) => URL.canParse(value) && ['http:', 'https:'].includes(new URL(value).protocol), {
    message: 'expected an http or https page URL',
  })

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

export const authRoute = route(
  name('auth'),
  description('Manage the browsers trusted by the conciv engine.'),
  envelopeFlag,
  revokeCommand,
  linkCommand,
)
