import {onCleanup, untrack, type Accessor} from 'solid-js'

import {
  Conciv,
  makeEngineRpcClient,
  makeQueryUtils,
  trustedAgain,
  useMutation,
  type ConcivClient,
  type EngineClient,
  type EngineConnection,
  type PageSource,
  type QueryUtils,
} from '@conciv/client'
import {widgetErrors} from '@conciv/errors'

import type {BrowserPage} from '../runtime/browser-tab/page.js'
import {useBrowserTab} from '../runtime/browser-tab/browser-tab-provider.js'
import {createBrowserEngine} from './browser-engine.js'
import {createConnectionStatus} from './connection-status.js'
import {usePlatform, type ConnectedEngine, type Platform} from './platform.js'
import {createSimpleContext} from './simple-context.js'

type EngineContext = {
  readonly engine: Accessor<ConnectedEngine | undefined>
  readonly servers: boolean
  readonly bind: (apiBase: string, token: string | undefined) => void
  readonly session: {read: () => string | null}
  readonly rpc: {readonly client: EngineClient; readonly utils: QueryUtils}
  readonly pluginClient: ConcivClient
  readonly connection: ReturnType<typeof createConnectionStatus>
}

const engineContext = createSimpleContext({
  name: 'Engine',
  gate: false,
  init: (): EngineContext => {
    const platform = usePlatform()
    const browserPage = useBrowserTab()
    const opened = openEngine(platform, browserPage.page)
    const engine = opened.engine
    const firstEngine = untrack(engine)
    const servers = firstEngine === undefined
    const session = {read: (): string | null => null}
    const client = makeEngineRpcClient(
      servers ? () => engine()?.connection : callsOnceConnected(() => (engine() ?? firstEngine).connection),
      {session: () => session.read()},
    )
    const utils = makeQueryUtils(client)
    reportPage(utils, browserPage)
    const bind = (apiBase: string, token: string | undefined): void => {
      if (opened.connect === undefined) throw widgetErrors.CANNOT_BIND()
      if (engine() !== undefined) throw widgetErrors.ALREADY_BOUND()
      opened.connect(apiBase, token)
    }
    return {
      engine,
      servers,
      bind,
      session,
      rpc: {client, utils},
      pluginClient: Conciv.make(client, {server: () => engine()?.apiBase ?? ''}),
      connection: createConnectionStatus({engine, servers, platform}),
    }
  },
})

export const EngineProvider = engineContext.provider
export const useEngine = engineContext.use
export const useEngineReachability = () => engineContext.use().connection.reachability
export const useConnected = () => engineContext.use().connection.connected
export const useRpc = (): EngineContext['rpc'] => engineContext.use().rpc
export const usePluginClient = (): ConcivClient => engineContext.use().pluginClient

function reportPage(utils: QueryUtils, page: BrowserPage): void {
  const report = useMutation(() => utils.tabs.state.mutationOptions({networkMode: 'always'}))
  const changes = new AbortController()
  onCleanup(() => changes.abort())
  page.onChange((tab) => report.mutate({tab}), changes.signal)
}

function openEngine(
  platform: Platform,
  page: PageSource,
): {readonly engine: Accessor<ConnectedEngine | undefined>; readonly connect: EngineContext['bind'] | undefined} {
  const source = platform.engine
  if (source.kind === 'given') {
    const given = source.connect(page)
    onCleanup(given.connection.dispose)
    return {engine: () => given, connect: undefined}
  }
  const browser = createBrowserEngine({
    apiBase: source.apiBase,
    tokenSource: source.tokenSource,
    timings: platform.timings?.engine,
    page,
  })
  onCleanup(browser.dispose)
  return {engine: browser.engine, connect: browser.connect}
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
