import {onCleanup, untrack, type Accessor} from 'solid-js'
import {
  Conciv,
  makeEngineRpcClient,
  makeQueryUtils,
  trustedAgain,
  type EngineClient,
  type EngineConnection,
  type EngineTrust,
  type ConcivClient,
  type QueryUtils,
} from '@conciv/client'
import {widgetErrors} from '@conciv/errors'
import {createBrowserEngine} from './browser-engine.js'
import {createConnectionStatus} from './connection-status.js'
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
} & ReturnType<typeof createConnectionStatus>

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

function openEngine(
  source: EngineSource,
  timings: ConcivTimings['engine'],
): {readonly engine: Accessor<ConnectedEngine | undefined>; readonly connect: EngineContext['bind'] | undefined} {
  if (source.kind === 'given') return {engine: () => source.engine, connect: undefined}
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
    const engine = opened.engine
    const firstEngine = untrack(engine)
    const session = {read: (): string | null => null}
    const client = makeEngineRpcClient(
      firstEngine === undefined
        ? () => engine()?.connection
        : callsOnceConnected(() => (engine() ?? firstEngine).connection),
      () => session.read(),
    )
    const bind = (apiBase: string, token: string | undefined): void => {
      if (opened.connect === undefined) throw widgetErrors.CANNOT_BIND()
      if (engine() !== undefined) throw widgetErrors.ALREADY_BOUND()
      opened.connect(apiBase, token)
    }
    const utils = makeQueryUtils(client)
    const conciv = Conciv.make(client, {server: () => engine()?.apiBase ?? ''})
    const servers = firstEngine === undefined
    return {
      engine,
      servers,
      bind,
      client,
      utils,
      conciv,
      session,
      trust: () => engine()?.connection.trust,
      ...createConnectionStatus(engine, servers, platform),
    }
  },
})

export const EngineProvider = engineContext.provider
export const useEngine = engineContext.use
export const useEngineReachability = () => engineContext.use().reachability
export const useConnected = () => engineContext.use().connected
