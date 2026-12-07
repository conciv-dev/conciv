import {log} from 'evlog'
import {createMemo, from, onCleanup, onMount, untrack, type Accessor, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import type {EngineConnection, EngineTrust, QueryClient, TrustStatus} from '@conciv/client'
import {Button, ButtonLabel, Dialog, PinInput, buttonClass} from '@conciv/ui-kit-system'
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
}

type LoginOutcome = 'trusted' | 'locked' | 'linkRefused'

type LoginNotice = 'none' | 'mismatch' | 'expired' | 'newCode' | 'failed' | 'requestFailed' | 'linkRefused'

const CODE_LENGTH = 6

const NOTICE_TEXT: Record<Exclude<LoginNotice, 'none'>, string> = {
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

async function exchangeMagicLink(trust: EngineTrust, code: string): Promise<'trusted' | 'refused' | 'failed'> {
  const exchanged = await trust.requestTrustWithCode(code).catch((error: unknown) => {
    log.error({action: 'login', message: 'the magic link code exchange failed', error})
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
  context: LoginRouteContext
  location: {href: string}
  cause: 'preload' | 'enter' | 'stay'
}): Promise<void> {
  const status = await bootLogin(input.context)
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
  const exchanged = code === undefined ? 'failed' : await exchangeMagicLink(trust, code)
  if (exchanged === 'trusted') return 'trusted'
  if (await login.requestTrust()) return 'trusted'
  return exchanged === 'refused' ? 'linkRefused' : 'locked'
}

export function EngineLoginDialog(props: {
  trust: EngineTrust
  close: LinkOptions
  notice?: 'linkRefused' | undefined
}): JSX.Element {
  const router = useRouter()
  const [view, setView] = createStore<{notice: LoginNotice}>({notice: untrack(() => props.notice) ?? 'none'})
  onCleanup(useLayers().register(() => true, false))
  const requestCode = (reissue: boolean, printed: LoginNotice = 'newCode'): void => {
    props.trust
      .requestAuthCode({reissue})
      .then(() => {
        if (reissue) setView('notice', printed)
      })
      .catch((error: unknown) => {
        log.error({action: 'login', message: 'could not ask the dev server for a login code', error})
        setView('notice', 'requestFailed')
      })
  }
  onMount(() => requestCode(false))
  const submit = (code: string, clear: () => void): void => {
    setView('notice', 'none')
    props.trust
      .requestTrustWithCode(code)
      .then((result) => {
        if ('token' in result) return
        clear()
        if (result.refused === 'expired') requestCode(true, 'expired')
        else setView('notice', result.refused)
      })
      .catch((error: unknown) => {
        log.error({action: 'login', message: 'the code exchange failed', error})
        setView('notice', 'failed')
        clear()
      })
  }
  const notice = (): string => (view.notice === 'none' ? '' : NOTICE_TEXT[view.notice])
  const alerting = (): boolean => view.notice !== 'none' && view.notice !== 'newCode'
  return (
    <div class="font-chat text-chat-text">
      <Dialog
        title="Authorize conciv"
        open
        onOpenChange={(open) => {
          if (!open) void router.navigate(props.close)
        }}
        dismissable
        footer={
          <div class="flex items-center justify-between gap-3">
            <Button variant="link" size="bare" class="min-h-11" onClick={() => requestCode(true)}>
              Send a new code
            </Button>
            <Link {...props.close} class={buttonClass({variant: 'outline'})}>
              <ButtonLabel>Close</ButtonLabel>
            </Link>
          </div>
        }
      >
        <div class="flex flex-col gap-3">
          <p class="text-sm text-chat-text-2">
            conciv can read your project, run commands and open your editor. Confirm it's you before continuing.
          </p>
          <p class="text-sm text-chat-text">Enter the 6-digit code printed in the terminal running your dev server.</p>
          <PinInput
            label="One-time authorization code"
            length={CODE_LENGTH}
            invalid={view.notice === 'mismatch'}
            digitLabel={(position, length) => `Digit ${position} of ${length}`}
            onValueChange={(value) => {
              if (view.notice !== 'none' && value.some((digit) => digit !== '')) setView('notice', 'none')
            }}
            onValueComplete={(code, controls) => submit(code, controls.clear)}
          />
          <div class="grid min-h-2lh text-sm">
            <p role="alert" class="col-start-1 row-start-1 text-chat-danger">
              {alerting() ? notice() : ''}
            </p>
            <p role="status" class="col-start-1 row-start-1 text-chat-text-2">
              {alerting() ? '' : notice()}
            </p>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
