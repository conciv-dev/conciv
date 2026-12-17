import {createMemo, onCleanup, untrack, type Accessor} from 'solid-js'

import {
  Conciv,
  makeEngineRpcClient,
  makeQueryUtils,
  mutationOptions,
  QueryMutationObserver,
  trustedAgain,
  useQueryClient,
  type ConcivClient,
  type EngineClient,
  type EngineConnection,
  type QueryUtils,
} from '@conciv/client'
import type {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import {widgetErrors} from '@conciv/errors'

import {reportBrowserTabChanges, useBrowserTab} from '../runtime/browser-tab/browser-tab-provider.js'
import {createBrowserEngine} from './browser-engine.js'
import {createConnectionStatus} from './connection-status.js'
import {usePlatform, type ConcivTimings, type ConnectedEngine, type EngineSource} from './platform.js'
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
    const {page} = useBrowserTab()
    const opened = openEngine(platform.engine, platform.timings?.engine)
    const engine = showingPage(opened.engine, page)
    const firstEngine = untrack(engine)
    const servers = firstEngine === undefined
    const session = {read: (): string | null => null}
    const client = makeEngineRpcClient(
      servers ? () => engine()?.connection : callsOnceConnected(() => (engine() ?? firstEngine).connection),
      {session: () => session.read()},
    )
    const utils = makeQueryUtils(client)
    reportPage(client, utils, page)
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

function showingPage(
  engine: Accessor<ConnectedEngine | undefined>,
  page: () => BrowserTab,
): Accessor<ConnectedEngine | undefined> {
  return createMemo(() => {
    const connected = engine()
    if (connected !== undefined) onCleanup(connected.connection.present(page))
    return connected
  })
}

function samePage(left: BrowserTab, right: BrowserTab): boolean {
  return (
    left.id === right.id &&
    left.url === right.url &&
    left.title === right.title &&
    left.focused === right.focused &&
    left.visible === right.visible
  )
}

function reportPage(client: EngineClient, utils: QueryUtils, page: () => BrowserTab): void {
  const reporting = new QueryMutationObserver(
    useQueryClient(),
    mutationOptions({
      mutationKey: utils.tabs.state.mutationKey(),
      mutationFn: (tab: BrowserTab) => client.tabs.state({tab}),
      networkMode: 'always',
    }),
  )
  const changes = new AbortController()
  onCleanup(() => {
    changes.abort()
    reporting.reset()
  })
  const sent = {page: page()}
  reportBrowserTabChanges(() => {
    const next = page()
    if (samePage(sent.page, next)) return
    sent.page = next
    void reporting.mutate(next).catch(() => undefined)
  }, changes.signal)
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
