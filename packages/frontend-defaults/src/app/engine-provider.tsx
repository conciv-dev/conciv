import {createEffect, createMemo, from, onCleanup, untrack, type Accessor} from 'solid-js'
import {
  Conciv,
  makeEngineRpcClient,
  makeQueryUtils,
  setupEngineReachability,
  trustedAgain,
  type EngineClient,
  type EngineConnection,
  type EngineTrust,
  type ConcivClient,
  type QueryUtils,
  type TrustStatus,
} from '@conciv/client'
import {CONNECTION_CHANGED_EVENT, type WidgetConnectionChangedDetail} from '@conciv/types/event-bus'
import {widgetErrors} from '@conciv/errors'
import {createBrowserEngine, type PlatformEngine} from './browser-engine.js'
import {engineLock, makeEngineReachability, type EngineReachability} from './reachability.js'
import {createSimpleContext} from './simple-context.js'
import {hostEvents, usePlatform, type ConcivTimings, type ConnectedEngine, type EngineSource} from './platform.js'

type EngineContext = {
  readonly engine: Accessor<ConnectedEngine | undefined>
  readonly servers: boolean
  readonly bind: (apiBase: string, token: string | undefined) => void
  readonly client: EngineClient
  readonly utils: QueryUtils
  readonly conciv: ConcivClient
  readonly session: {read: () => string | null}
  readonly trust: Accessor<EngineTrust | undefined>
  readonly status: () => TrustStatus | undefined
  readonly locked: () => boolean
  readonly reachability: EngineReachability
  readonly connected: () => boolean
}

function holdEngine(connection: EngineConnection | undefined): EngineTrust | undefined {
  if (connection === undefined) return undefined
  onCleanup(setupEngineReachability(connection))
  return connection.trust
}

function callsOnceConnected(connection: () => EngineConnection): () => EngineConnection {
  return () => {
    const current = connection()
    return {
      ...current,
      link: {
        call: async (path, input, options) => {
          if (path[0] !== 'auth')
            await trustedAgain(
              current.trust,
              options.signal,
              (status) => status === 'trusted' || status === 'unreachable',
            )
          options.signal?.throwIfAborted()
          return current.link.call(path, input, options)
        },
      },
    }
  }
}

function connectedEngine(engine: Accessor<PlatformEngine>): Accessor<ConnectedEngine | undefined> {
  return createMemo(() => {
    const current = engine()
    return current.kind === 'bound' ? current : undefined
  })
}

function openEngine(
  source: EngineSource,
  timings: ConcivTimings['engine'],
): {readonly engine: Accessor<PlatformEngine>; readonly connect: EngineContext['bind'] | undefined} {
  if (source.kind === 'given') {
    const given: PlatformEngine = {kind: 'bound', apiBase: source.engine.apiBase, connection: source.engine.connection}
    return {engine: () => given, connect: undefined}
  }
  const browser = createBrowserEngine({apiBase: source.apiBase, tokenSource: source.tokenSource, timings})
  onCleanup(browser.dispose)
  return {engine: browser.engine, connect: browser.connect}
}

const engineContext = createSimpleContext({
  name: 'Engine',
  gate: false,
  init: (): EngineContext => {
    const platform = usePlatform()
    const opened = openEngine(platform.engine, platform.timings?.engine)
    const engine = connectedEngine(opened.engine)
    const firstEngine = untrack(engine)
    const session = {read: (): string | null => null}
    const client = makeEngineRpcClient(
      firstEngine === undefined
        ? () => engine()?.connection
        : callsOnceConnected(() => (engine() ?? firstEngine).connection),
      () => session.read(),
    )
    const trust = createMemo(() => holdEngine(engine()?.connection))
    const bind = (apiBase: string, token: string | undefined): void => {
      if (opened.connect === undefined) throw widgetErrors.CANNOT_BIND()
      if (engine() !== undefined) throw widgetErrors.ALREADY_BOUND()
      opened.connect(apiBase, token)
    }
    const utils = makeQueryUtils(client)
    const conciv = Conciv.make(client, {server: () => engine()?.apiBase ?? ''})
    const followed = createMemo(() => {
      const current = trust()
      return current === undefined
        ? undefined
        : from<TrustStatus>((set) => current.subscribe((next) => set(next)), current.status())
    })
    const status = (): TrustStatus | undefined => followed()?.()
    const locked = (): boolean => {
      const current = untrack(status)
      return current !== undefined && engineLock(current) !== null
    }
    const servers = firstEngine === undefined
    const connected = (): boolean => {
      if (servers) return engine() !== undefined
      const current = status()
      return current === 'trusted' || current === 'unreachable'
    }
    createEffect(() => {
      const detail: WidgetConnectionChangedDetail = {widget: platform.id, connected: connected()}
      hostEvents(platform.host).dispatchEvent(
        new CustomEvent(CONNECTION_CHANGED_EVENT, {detail, bubbles: true, composed: true}),
      )
    })
    const reachability = makeEngineReachability(() => status(), platform.timings?.engine)
    return {engine, servers, bind, client, utils, conciv, session, trust, status, locked, reachability, connected}
  },
})

export const EngineProvider = engineContext.provider
export const useEngine = engineContext.use
export const useEngineReachability = () => engineContext.use().reachability
export const useConnected = () => engineContext.use().connected
