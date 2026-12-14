import {createMemo, onCleanup, untrack, type Accessor} from 'solid-js'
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
} from '@conciv/client'
import {widgetErrors} from '@conciv/errors'
import {createBrowserEngine, type PlatformEngine} from './browser-engine.js'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {engineConnected, engineLocked, trustStatus, type EngineLogin} from './engine-login.js'
import {createSimpleContext} from './simple-context.js'
import {usePlatform, type ConcivTimings, type ConnectedEngine, type EngineSource} from './platform.js'

type EngineContext = {
  readonly engine: Accessor<ConnectedEngine | undefined>
  readonly servers: boolean
  readonly bind: (apiBase: string, token: string | undefined) => void
  readonly client: EngineClient
  readonly utils: QueryUtils
  readonly conciv: ConcivClient
  readonly session: {read: () => string | null}
  readonly trust: Accessor<EngineTrust | undefined>
  readonly locked: () => boolean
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
          if (path[0] !== 'auth') await trustedAgain(current.trust, options.signal, engineConnected)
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

export const {use: useEngine, provider: EngineProvider} = createSimpleContext({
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
    const locked = (): boolean => {
      const current = untrack(trust)
      return current !== undefined && engineLocked(current.status())
    }
    const bind = (apiBase: string, token: string | undefined): void => {
      if (opened.connect === undefined) throw widgetErrors.CANNOT_BIND()
      if (engine() !== undefined) throw widgetErrors.ALREADY_BOUND()
      opened.connect(apiBase, token)
    }
    const utils = makeQueryUtils(client)
    const conciv = Conciv.make(client, {server: () => engine()?.apiBase ?? ''})
    return {engine, servers: firstEngine === undefined, bind, client, utils, conciv, session, trust, locked}
  },
})

export function useLogin(): EngineLogin | undefined {
  const {engine, servers, trust: engineTrust} = useEngine()
  const firstEngine = untrack(engine)
  if (servers || firstEngine === undefined) return undefined
  const trust = (): EngineTrust => engineTrust() ?? firstEngine.connection.trust
  const status = createMemo(() => trustStatus(trust()))
  return {
    trust,
    status: () => status()(),
    requestTrust: () => trust().requestTrust(),
    log: useLog(),
  }
}

export function useConnected(): () => boolean {
  const {engine} = useEngine()
  const login = useLogin()
  return () => (login === undefined ? engine() !== undefined : engineConnected(login.status()))
}
