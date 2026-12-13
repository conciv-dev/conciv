import {useLog} from '@conciv/frontend-plugin-api/host'
import type {Log} from 'evlog'
import {createMemo, from, onCleanup, onMount, untrack, type Accessor, type JSX} from 'solid-js'
import {createKeyed} from '@conciv/frontend-plugin-api'
import {useMutation, type EngineConnection, type EngineTrust, type QueryClient, type TrustStatus} from '@conciv/client'
import {Button, ButtonLabel, Dialog, PinInput, buttonClass, type PinInputControls} from '@conciv/ui-kit-system'
import {widgetErrors} from '@conciv/errors'
import {redirect, useRouter, type LinkOptions} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {useLayers} from './context.js'
import {Link} from '../lib/link.js'

export type EngineLogin = {
  trust: Accessor<EngineTrust>
  status: Accessor<TrustStatus>
  requestTrust: () => Promise<boolean>
  takeLinkCode: () => string | undefined
  log: Log
}

type LoginOutcome = 'trusted' | 'locked' | 'linkRefused'

type LoginNotice =
  | 'none'
  | 'authorizing'
  | 'mismatch'
  | 'expired'
  | 'newCode'
  | 'failed'
  | 'requestFailed'
  | 'linkRefused'

const CODE_LENGTH = 6

const NOTICE_TEXT: Record<Exclude<LoginNotice, 'none'>, string> = {
  authorizing: 'Authorizing…',
  mismatch: widgetErrors.LOGIN_CODE_MISMATCH().message,
  expired: widgetErrors.LOGIN_CODE_EXPIRED().message,
  newCode: 'A new code was printed in your terminal.',
  failed: widgetErrors.LOGIN_FAILED().message,
  requestFailed: widgetErrors.LOGIN_CODE_NOT_SENT().message,
  linkRefused: 'That sign-in link was already used or has expired. Enter the code your terminal prints.',
}

export function trustStatus(trust: EngineTrust): Accessor<TrustStatus> {
  return from<TrustStatus>((set) => trust.subscribe((status) => set(status)), trust.status())
}

export function createEngineLogin(connection: Accessor<EngineConnection>, linkCode?: string): EngineLogin {
  const trust = createMemo(() => connection().trust)
  const status = createMemo(() => trustStatus(trust()))
  const unspent = {code: linkCode}
  return {
    trust,
    status: () => status()(),
    requestTrust: () => trust().requestTrust(),
    takeLinkCode: () => {
      const code = unspent.code
      unspent.code = undefined
      return code
    },
    log: useLog(),
  }
}

export function engineConnected(status: TrustStatus): boolean {
  return status === 'trusted' || status === 'unreachable'
}

export function becameTrusted(status: TrustStatus, previous: TrustStatus): boolean {
  return status === 'trusted' && previous !== 'trusted'
}

export type EngineLock = 'logged-out' | 'revoked' | null

export function engineLock(status: TrustStatus): EngineLock {
  if (status === 'revoked') return 'revoked'
  if (status === 'untrusted') return 'logged-out'
  return null
}

export function engineLocked(status: TrustStatus): boolean {
  return engineLock(status) !== null
}

type TrustHandlers = {rerunRefused?: () => void; trusted?: () => void; revoked?: () => void}

function watchTrust(trust: EngineTrust, handlers: TrustHandlers): void {
  untrack(() => {
    if (trust.isTrusted()) handlers.trusted?.()
    if (engineLock(trust.status()) === 'revoked') handlers.revoked?.()
  })
  onCleanup(
    trust.subscribe((status, previous) => {
      if (engineLock(status) === 'revoked') handlers.revoked?.()
      if (!becameTrusted(status, previous)) return
      handlers.rerunRefused?.()
      handlers.trusted?.()
    }),
  )
}

export function watchEngineTrust(trust: () => EngineTrust | undefined, handlers: TrustHandlers): void {
  createKeyed(trust, (current) => watchTrust(current, handlers))
}

async function exchangeMagicLink(
  trust: EngineTrust,
  code: string,
  log: Log,
): Promise<'trusted' | 'refused' | 'failed'> {
  const exchanged = await trust.requestTrustWithCode(code).catch((error: unknown) => {
    log.error({message: 'the magic link code exchange failed', action: 'login', error})
    return null
  })
  if (exchanged === null) return 'failed'
  return 'token' in exchanged ? 'trusted' : 'refused'
}

export function engineLoginQueryOptions(apiBase: string, login: EngineLogin) {
  return {
    queryKey: ['conciv', 'engine-login', apiBase] as const,
    queryFn: () => resolveEngineLogin(login),
    networkMode: 'always' as const,
    gcTime: Infinity,
  }
}

type LoginRouteContext = {queryClient: QueryClient; apiBase: () => string; login?: EngineLogin}

async function bootLogin(context: LoginRouteContext): Promise<TrustStatus | undefined> {
  const login = context.login
  if (login === undefined) return undefined
  await context.queryClient.ensureQueryData(engineLoginQueryOptions(context.apiBase(), login))
  return login.status()
}

export async function ensureLoggedIn(input: {
  context: {conciv: LoginRouteContext}
  location: {href: string}
  cause: 'preload' | 'enter' | 'stay'
}): Promise<void> {
  const status = await bootLogin(input.context.conciv)
  if (status === undefined || input.cause !== 'enter' || !engineLocked(status)) return
  throw redirect({state: SYSTEM_MOVE, to: '/login', search: {redirect: input.location.href}})
}

export async function loggedIn(context: LoginRouteContext): Promise<boolean> {
  const status = await bootLogin(context)
  return status === undefined || status === 'trusted'
}

async function resolveEngineLogin(login: EngineLogin): Promise<LoginOutcome> {
  const code = login.takeLinkCode()
  const trust = login.trust()
  if (await trust.requestTrust({storedOnly: true})) return 'trusted'
  if (trust.status() === 'unreachable') return 'locked'
  const exchanged = code === undefined ? 'failed' : await exchangeMagicLink(trust, code, login.log)
  if (exchanged === 'trusted') return 'trusted'
  if (await login.requestTrust()) return 'trusted'
  return exchanged === 'refused' ? 'linkRefused' : 'locked'
}

export function EngineLoginDialog(props: {
  trust: EngineTrust
  close: LinkOptions
  notice?: 'linkRefused' | undefined
}): JSX.Element {
  const log = useLog()
  const router = useRouter()
  onCleanup(useLayers().register(() => true, false))
  const ask = useMutation(() => ({
    networkMode: 'always',
    mutationFn: (reissue: boolean) => props.trust.requestAuthCode({reissue}),
    onError: (error: unknown) =>
      log.error({message: 'could not ask the dev server for a login code', action: 'login', error}),
  }))
  const exchange = useMutation(() => ({
    networkMode: 'always',
    mutationFn: (code: string) => props.trust.requestTrustWithCode(code),
    onSuccess: (result) => {
      if ('refused' in result)
        log.info({message: 'the dev server refused the login code', action: 'login', refused: result.refused})
    },
    onError: (error: unknown) => log.error({message: 'the code exchange failed', action: 'login', error}),
  }))
  onMount(() => ask.mutate(false))
  const pin: {controls: PinInputControls | null} = {controls: null}
  const exchangeNotice = (): LoginNotice | undefined => {
    if (exchange.isError) return 'failed'
    return exchange.data && 'refused' in exchange.data ? exchange.data.refused : undefined
  }
  const askNotice = (): LoginNotice | undefined => {
    if (ask.isError) return 'requestFailed'
    return ask.isSuccess && ask.variables === true ? 'newCode' : undefined
  }
  const current = createMemo((): LoginNotice => {
    if (exchange.isPending) return 'authorizing'
    const latest = exchange.submittedAt > ask.submittedAt ? exchangeNotice() : askNotice()
    const untouched = exchange.isIdle && ask.variables === false
    return latest ?? (untouched ? props.notice : undefined) ?? 'none'
  })
  const notice = (): string => {
    const shown = current()
    return shown === 'none' ? '' : NOTICE_TEXT[shown]
  }
  const alerting = (): boolean => !['none', 'authorizing', 'newCode'].includes(current())
  return (
    <div class="font-sans color-base">
      <Dialog
        title="Authorize conciv"
        open
        onOpenChange={(open) => {
          if (!open) void router.navigate(props.close)
        }}
        dismissable
        footer={
          <div class="flex items-center justify-between gap-3">
            <Button
              variant="link"
              size="bare"
              class="min-h-11"
              disabled={exchange.isPending}
              onClick={() => ask.mutate(true, {onSuccess: () => pin.controls?.focus()})}
            >
              Send a new code
            </Button>
            <Link {...props.close} class={buttonClass({variant: 'outline'})}>
              <ButtonLabel>Close</ButtonLabel>
            </Link>
          </div>
        }
      >
        <div class="flex flex-col gap-3">
          <p class="text-base color-muted">
            conciv can read your project, run commands and open your editor. Confirm it's you before continuing.
          </p>
          <p class="text-base color-base">Enter the 6-digit code printed in the terminal running your dev server.</p>
          <PinInput
            label="One-time authorization code"
            length={CODE_LENGTH}
            invalid={current() === 'mismatch'}
            disabled={exchange.isPending}
            onReady={(controls) => {
              pin.controls = controls
            }}
            digitLabel={(position, length) => `Digit ${position} of ${length}`}
            onValueChange={(value) => {
              if (current() === 'none' || value.every((digit) => digit === '')) return
              exchange.reset()
              ask.reset()
            }}
            onValueComplete={(code, controls) =>
              exchange.mutate(code, {
                onSettled: (result) => {
                  if (result !== undefined && !('refused' in result)) return
                  controls.clear()
                },
              })
            }
          />
          <div class="grid min-h-2lh text-base">
            <p role="alert" class="col-start-1 row-start-1 color-error">
              {alerting() ? notice() : ''}
            </p>
            <p role="status" class="col-start-1 row-start-1 color-muted">
              {alerting() ? '' : notice()}
            </p>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
