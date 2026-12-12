import {useLog} from '@conciv/frontend-plugin-api/host'
import type {Log} from 'evlog'
import {createMemo, from, on, onCleanup, onMount, untrack, type Accessor, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {
  engineOnline,
  makeBrowserEngineConnection,
  makeEngineRpcClient,
  normalizeApiBase,
  setupEngineReachability,
  sustainedEngineOffline,
  trustedAgain,
  useMutation,
  type EngineClient,
  type EngineConnection,
  type EngineConnectionTimings,
  type EngineTokenSource,
  type EngineTrust,
  type QueryClient,
  type TrustStatus,
} from '@conciv/client'
import {consumeMagicLinkCode} from '@conciv/client/magic-link'
import {Button, ButtonLabel, Dialog, PinInput, buttonClass, type PinInputControls} from '@conciv/ui-kit-system'
import {widgetErrors} from '@conciv/errors'
import {redirect, useRouter, type LinkOptions} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {EngineContext, useAppQueryClient, useLayers} from './context.js'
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

function trustStatus(trust: EngineTrust): Accessor<TrustStatus> {
  return from<TrustStatus>((set) => trust.subscribe((status) => set(status)), trust.status())
}

function createEngineLogin(connection: Accessor<EngineConnection>, linkCode?: string): EngineLogin {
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

function engineConnected(status: TrustStatus): boolean {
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

function engineLoginQueryOptions(apiBase: string, login: EngineLogin) {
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
    <div class="font-chat color-base">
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
          <p class="text-sm color-muted">
            conciv can read your project, run commands and open your editor. Confirm it's you before continuing.
          </p>
          <p class="text-sm color-base">Enter the 6-digit code printed in the terminal running your dev server.</p>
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
          <div class="grid min-h-2lh text-sm">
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

export type EngineBinding = {readonly apiBase: string; readonly connection: EngineConnection}

export type WidgetEngine =
  | {readonly kind: 'browser'; readonly apiBase: string | undefined; readonly tokenSource?: EngineTokenSource}
  | ({
      readonly kind: 'bound'
      readonly rebind?: (apiBase: string, token: string | undefined) => EngineConnection
    } & EngineBinding)

export type EngineReachability = ReturnType<typeof makeEngineReachability>

export type EngineValue = {
  rpc: EngineClient
  servers: boolean
  apiBase: () => string
  connection: () => EngineConnection | undefined
  connected: () => boolean
  connectionGeneration: () => number
  trust: Accessor<EngineTrust | undefined>
  locked: () => boolean
  reachability: EngineReachability
  login: EngineLogin | undefined
  booted: Promise<LoginOutcome | undefined>
  connect: ((apiBase: string, token: string | undefined) => void) | undefined
  bindApiBase: ((apiBase: string, token: string | undefined) => void) | undefined
  bindActiveSession: (read: () => string | null) => void
}

type EngineProviderProps = {
  engine: WidgetEngine
  timings?: Partial<EngineConnectionTimings>
  loginCode?: string
  onClient: (client: EngineClient) => void
  children: JSX.Element
}

type Asked = {apiBase: string; token: string | undefined}

function firstAsk(engine: WidgetEngine): Asked | undefined {
  if (engine.kind === 'bound' || engine.apiBase === undefined) return undefined
  return {apiBase: engine.apiBase === '' ? '' : normalizeApiBase(engine.apiBase), token: undefined}
}

function openBinding(
  engine: WidgetEngine,
  asked: Asked | undefined,
  options: {log: Log; timings: Partial<EngineConnectionTimings> | undefined},
): EngineBinding | undefined {
  if (engine.kind === 'bound') {
    if (asked === undefined || engine.rebind === undefined) return engine
    return {apiBase: asked.apiBase, connection: engine.rebind(asked.apiBase, asked.token)}
  }
  if (asked === undefined) return undefined
  const connection = makeBrowserEngineConnection(asked.apiBase, {
    token: asked.token,
    tokenSource: asked.token === undefined ? engine.tokenSource : undefined,
    timings: options.timings,
    log: options.log,
  })
  onCleanup(() => connection.dispose())
  return {apiBase: asked.apiBase, connection}
}

function callsOnceConnected(connection: () => EngineConnection): () => EngineConnection {
  return () => {
    const current = connection()
    return {
      ...current,
      link: {
        call: async (path, input, options) => {
          if (path[0] !== 'auth') await trustedAgain(current.trust, options.signal, engineConnected)
          options.signal?.throwIfAborted()
          return current.link.call(path, input, options)
        },
      },
    }
  }
}

function holdEngine(connection: EngineConnection | undefined): EngineTrust | undefined {
  if (connection === undefined) return undefined
  onCleanup(setupEngineReachability(connection))
  return connection.trust
}

function makeEngineReachability(
  connection: Accessor<EngineConnection | undefined>,
  timings: Partial<EngineConnectionTimings> | undefined,
) {
  const status = createMemo(() => {
    const current = connection()
    return current === undefined ? undefined : trustStatus(current.trust)
  })
  const locked = createMemo(() => {
    const read = status()
    return read === undefined ? null : engineLock(read())
  })
  return {online: engineOnline(), sustainedOffline: sustainedEngineOffline(timings?.offlineGraceMs), locked}
}

function connectionGenerations(apiBase: () => string): () => number {
  return createMemo(
    on(apiBase, (_apiBase, _previous, generation: number | undefined) =>
      generation === undefined ? 0 : generation + 1,
    ),
  )
}

function openBindings(
  engine: WidgetEngine,
  options: {log: Log; timings: Partial<EngineConnectionTimings> | undefined},
) {
  const [asked, setAsked] = createStore<{current: Asked | undefined}>({current: firstAsk(engine)})
  const binding = createMemo(() => {
    const current = asked.current && {apiBase: asked.current.apiBase, token: asked.current.token}
    return untrack(() => openBinding(engine, current, options))
  })
  const connect = (apiBase: string, token: string | undefined): void => {
    setAsked({current: {apiBase, token}})
  }
  return {binding, connect, first: untrack(binding)}
}

export function EngineProvider(props: EngineProviderProps): JSX.Element {
  const log = useLog()
  const queryClient = useAppQueryClient()
  const engine = untrack(() => props.engine)
  const timings = untrack(() => props.timings)
  const onClient = untrack(() => props.onClient)
  const loginCode = untrack(() => props.loginCode)
  const {binding, connect, first} = openBindings(engine, {log, timings})
  const connection = (): EngineConnection | undefined => binding()?.connection
  const apiBase = (): string => binding()?.apiBase ?? ''
  const session = {read: (): string | null => null}
  const canConnect = engine.kind === 'browser' || engine.rebind !== undefined
  const trust = createMemo(() => holdEngine(connection()))
  const rpc =
    first === undefined
      ? makeEngineRpcClient(connection, () => session.read())
      : makeEngineRpcClient(
          callsOnceConnected(() => (binding() ?? first).connection),
          () => session.read(),
        )
  onClient(rpc)
  const login =
    first === undefined
      ? undefined
      : createEngineLogin(() => (binding() ?? first).connection, loginCode ?? consumeMagicLinkCode())
  const booted =
    login === undefined
      ? Promise.resolve(undefined)
      : queryClient.fetchQuery(engineLoginQueryOptions(apiBase(), login)).catch((error: unknown) => {
          log.error({message: 'the boot login failed', action: 'login', error})
          return undefined
        })
  const value: EngineValue = {
    rpc,
    servers: first === undefined,
    apiBase,
    connection,
    connected: login === undefined ? () => binding() !== undefined : () => engineConnected(login.status()),
    connectionGeneration: first === undefined ? () => 0 : connectionGenerations(apiBase),
    trust,
    locked: () => {
      const current = untrack(trust)
      return current !== undefined && engineLocked(current.status())
    },
    reachability: makeEngineReachability(connection, timings),
    login,
    booted,
    connect: canConnect ? connect : undefined,
    bindApiBase:
      first === undefined
        ? (nextApiBase, token) => {
            if (!canConnect) throw widgetErrors.CANNOT_BIND()
            if (binding() !== undefined) throw widgetErrors.ALREADY_BOUND()
            connect(nextApiBase, token)
          }
        : undefined,
    bindActiveSession: (read) => {
      session.read = read
    },
  }
  return <EngineContext.Provider value={value}>{props.children}</EngineContext.Provider>
}
