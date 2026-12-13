import {createMemo, onCleanup, untrack, type Accessor} from 'solid-js'
import {makeEngineRpcClient, trustedAgain, type EngineClient, type EngineConnection} from '@conciv/client'
import {createBrowserEngine, type PlatformEngine} from './browser-engine.js'
import {engineConnected} from './engine-login.js'
import {createSimpleContext} from './simple-context.js'
import {useBrowserTab} from '../runtime/browser-tab/browser-tab-provider.js'
import {usePlatform, type ConcivTimings, type ConnectedEngine, type EngineSource} from './platform.js'

type EngineContext = {
  readonly engine: Accessor<ConnectedEngine | undefined>
  readonly connect: ((apiBase: string, token: string | undefined) => void) | undefined
  readonly client: EngineClient
  readonly session: {read: () => string | null}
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
): {readonly engine: Accessor<PlatformEngine>; readonly connect: EngineContext['connect']} {
  if (source.kind === 'given') {
    const given: PlatformEngine = {kind: 'bound', apiBase: source.engine.apiBase, connection: source.engine.connection}
    return {engine: () => given, connect: undefined}
  }
  const browser = createBrowserEngine({
    apiBase: source.apiBase,
    tokenSource: source.tokenSource,
    timings,
    browserTab: useBrowserTab().tab,
  })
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
    return {engine, connect: opened.connect, client, session}
  },
})
