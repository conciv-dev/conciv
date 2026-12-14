import {useLog} from '@conciv/frontend-plugin-api/host'
import {consumeMagicLinkCode} from '@conciv/client/magic-link'
import {createMemo, from, onCleanup, untrack} from 'solid-js'
import {mutationOptions, QueryMutationObserver, useQueryClient, type TrustStatus} from '@conciv/client'
import {redirect, type ParsedLocation} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import type {ConcivRouterContext} from '../router.js'
import {useEngine} from './engine-provider.js'
import {usePlatform} from './platform.js'
import {engineLock} from './reachability.js'
import {createSimpleContext} from './simple-context.js'

const loginContext = createSimpleContext({
  name: 'Login',
  init: () => {
    const {engine, utils} = useEngine()
    const first = untrack(engine)
    if (first === undefined) return {login: undefined}
    const log = useLog()
    const trust = first.connection.trust
    const linkCode = usePlatform().loginCode ?? consumeMagicLinkCode()
    const unmounted = new AbortController()
    onCleanup(() => unmounted.abort())
    const logFailure = (message: string) => (error: unknown) => {
      if (!unmounted.signal.aborted) log.error({message, action: 'login', error})
    }
    const exchange = mutationOptions({
      mutationKey: utils.auth.exchange.mutationKey(),
      mutationFn: (code: string) => trust.requestTrustWithCode(code),
      networkMode: 'always',
      onSuccess: (result) => {
        if (result.type === 'refused')
          log.info({message: 'the dev server refused the login code', action: 'login', refused: result.reason})
      },
      onError: logFailure('the code exchange failed'),
    })
    const requestCode = mutationOptions({
      mutationKey: utils.auth.requestCode.mutationKey(),
      mutationFn: (request: {reissue: boolean}) => trust.requestAuthCode(request),
      networkMode: 'always',
      onError: logFailure('could not ask the dev server for a login code'),
    })
    const observer = new QueryMutationObserver(useQueryClient(), exchange)
    onCleanup(() => observer.reset())
    const result = from((set) => observer.subscribe(set), observer.getCurrentResult())
    const status = from<TrustStatus>((set) => trust.subscribe((next) => set(next)), trust.status())
    const spent = createMemo((was: boolean) => was || status() === 'trusted', false)
    const boot = async (): Promise<void> => {
      if ((await trust.requestTrust({storedOnly: true})) || trust.status() === 'unreachable') return
      if (linkCode !== undefined && !unmounted.signal.aborted) await observer.mutate(linkCode).catch(() => undefined)
      if (!unmounted.signal.aborted) await trust.requestTrust()
    }
    return {
      login: {
        status,
        requestTrust: () => trust.requestTrust(),
        booted: boot().catch(logFailure('the boot login failed')),
        linkRefused: () => !spent() && result().data?.type === 'refused',
        exchange,
        requestCode,
      },
    }
  },
})

export const LoginProvider = loginContext.provider

export function useLogin() {
  return loginContext.use().login
}

export type Login = NonNullable<ReturnType<typeof useLogin>>

export function useConnected(): () => boolean {
  const {engine} = useEngine()
  const login = useLogin()
  return () => {
    if (login === undefined) return engine() !== undefined
    return login.status() === 'trusted' || login.status() === 'unreachable'
  }
}

type GuardInput = {context: ConcivRouterContext; location: ParsedLocation; cause: 'preload' | 'enter' | 'stay'}

export async function ensureLoggedIn({context, location, cause}: GuardInput): Promise<void> {
  const {login} = context.conciv
  await login?.booted
  if (login === undefined || cause !== 'enter' || engineLock(login.status()) === null) return
  throw redirect({state: SYSTEM_MOVE, to: '/login', search: {redirect: location.href}})
}

export async function loggedIn({conciv: {login}}: ConcivRouterContext): Promise<boolean> {
  await login?.booted
  return login === undefined || login.status() === 'trusted'
}
