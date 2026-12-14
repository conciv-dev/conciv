import {useLog} from '@conciv/frontend-plugin-api/host'
import type {Log} from 'evlog'
import {createMemo, from, onCleanup, onMount, untrack, type Accessor, type JSX} from 'solid-js'
import {createKeyed} from '@conciv/frontend-plugin-api'
import {
  QueryMutationObserver,
  useMutation,
  type EngineTrust,
  type QueryClient,
  type QueryUtils,
  type TrustStatus,
} from '@conciv/client'
import {Button, ButtonLabel, Dialog, PinInput, buttonClass, type PinInputControls} from '@conciv/ui-kit-system'
import {widgetErrors} from '@conciv/errors'
import {redirect, useRouter, type LinkOptions} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {useLayers} from './context.js'
import {Link} from '../lib/link.js'

export type EngineLogin = ReturnType<typeof createEngineLogin>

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

export function engineConnected(status: TrustStatus): boolean {
  return status === 'trusted' || status === 'unreachable'
}

export function becameTrusted(status: TrustStatus, previous: TrustStatus): boolean {
  return status === 'trusted' && previous !== 'trusted'
}

type TrustHandlers = {rerunRefused: () => void; trusted?: () => void; revoked?: () => void}

export function watchTrust(trust: () => EngineTrust | undefined, handlers: TrustHandlers): void {
  createKeyed(trust, (current) => {
    untrack(() => {
      if (current.isTrusted()) handlers.trusted?.()
      if (engineLock(current.status()) === 'revoked') handlers.revoked?.()
    })
    onCleanup(
      current.subscribe((status, previous) => {
        if (engineLock(status) === 'revoked') handlers.revoked?.()
        if (!becameTrusted(status, previous)) return
        handlers.rerunRefused()
        handlers.trusted?.()
      }),
    )
  })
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

type LoginInput = {utils: QueryUtils; trust: () => EngineTrust; log: Log; linkCode: string | undefined}

async function bootLogin(input: LoginInput, exchange: (code: string) => Promise<unknown>, signal: AbortSignal) {
  const trust = input.trust()
  if ((await trust.requestTrust({storedOnly: true})) || trust.status() === 'unreachable' || signal.aborted) return
  if (input.linkCode !== undefined)
    await exchange(input.linkCode).catch((error: unknown) => {
      if (!signal.aborted) input.log.error({message: 'the magic link code exchange failed', action: 'login', error})
    })
  if (!signal.aborted) await trust.requestTrust()
}

export function createEngineLogin(input: LoginInput, queryClient: QueryClient) {
  const exchange = {
    mutationKey: input.utils.auth.exchange.mutationKey(),
    mutationFn: (code: string) => input.trust().requestTrustWithCode(code),
  }
  const observer = new QueryMutationObserver(queryClient, {...exchange, networkMode: 'always'})
  const result = from((set) => observer.subscribe(set), observer.getCurrentResult())
  const unmounted = new AbortController()
  onCleanup(() => unmounted.abort())
  onCleanup(() => observer.reset())
  const booted = bootLogin(input, (code) => observer.mutate(code), unmounted.signal).catch((error: unknown) => {
    if (!unmounted.signal.aborted) input.log.error({message: 'the boot login failed', action: 'login', error})
  })
  const statuses = createMemo(() => trustStatus(input.trust()))
  const spent = createMemo((was: boolean) => was || statuses()() === 'trusted', false)
  return {
    status: () => statuses()(),
    requestTrust: () => input.trust().requestTrust(),
    booted,
    linkRefused: () => !spent() && 'refused' in (result().data ?? {}),
    exchange,
    requestCode: {
      mutationKey: input.utils.auth.requestCode.mutationKey(),
      mutationFn: (request: {reissue: boolean}) => input.trust().requestAuthCode(request),
    },
  }
}

type LoginRouteContext = {login?: EngineLogin}

export async function ensureLoggedIn(input: {
  context: {conciv: LoginRouteContext}
  location: {href: string}
  cause: 'preload' | 'enter' | 'stay'
}): Promise<void> {
  const {login} = input.context.conciv
  await login?.booted
  if (login === undefined || input.cause !== 'enter' || !engineLocked(login.status())) return
  throw redirect({state: SYSTEM_MOVE, to: '/login', search: {redirect: input.location.href}})
}

export async function loggedIn({login}: LoginRouteContext): Promise<boolean> {
  await login?.booted
  return login === undefined || login.status() === 'trusted'
}

export function EngineLoginDialog(props: {login: EngineLogin; close: LinkOptions}): JSX.Element {
  const log = useLog()
  const router = useRouter()
  onCleanup(useLayers().register(() => true, false))
  const ask = useMutation(() => ({
    ...props.login.requestCode,
    networkMode: 'always',
    onError: (error: unknown) =>
      log.error({message: 'could not ask the dev server for a login code', action: 'login', error}),
  }))
  const exchange = useMutation(() => ({
    ...props.login.exchange,
    networkMode: 'always',
    onSuccess: (result) => {
      if ('refused' in result)
        log.info({message: 'the dev server refused the login code', action: 'login', refused: result.refused})
    },
    onError: (error: unknown) => log.error({message: 'the code exchange failed', action: 'login', error}),
  }))
  onMount(() => ask.mutate({reissue: false}))
  const pin: {controls: PinInputControls | null} = {controls: null}
  const exchangeNotice = (): LoginNotice | undefined => {
    if (exchange.isError) return 'failed'
    return exchange.data && 'refused' in exchange.data ? exchange.data.refused : undefined
  }
  const askNotice = (): LoginNotice | undefined => {
    if (ask.isError) return 'requestFailed'
    return ask.isSuccess && ask.variables?.reissue === true ? 'newCode' : undefined
  }
  const current = createMemo((): LoginNotice => {
    if (exchange.isPending) return 'authorizing'
    const latest = exchange.submittedAt > ask.submittedAt ? exchangeNotice() : askNotice()
    const untouched = exchange.isIdle && ask.variables?.reissue === false
    return latest ?? (untouched && props.login.linkRefused() ? 'linkRefused' : 'none')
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
              onClick={() => ask.mutate({reissue: true}, {onSuccess: () => pin.controls?.focus()})}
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
