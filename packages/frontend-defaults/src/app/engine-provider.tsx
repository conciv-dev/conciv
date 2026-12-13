import {createMemo, onCleanup, untrack, type Accessor} from 'solid-js'
import {makeEngineRpcClient, trustedAgain, type EngineClient, type EngineConnection} from '@conciv/client'
import {createBrowserEngine} from './browser-engine.js'
import {engineConnected} from './engine-login.js'
import {createSimpleContext} from './simple-context.js'
import {
  usePlatform,
  type ConcivTimings,
  type EngineBinding,
  type EngineSource,
  type PlatformEngine,
} from './platform.js'

export type EngineContext = {
  readonly engine: Accessor<PlatformEngine>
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

export function boundEngine(engine: Accessor<PlatformEngine>): Accessor<EngineBinding | undefined> {
  return createMemo(() => {
    const current = engine()
    return current.kind === 'bound' ? current : undefined
  })
}

function openEngine(source: EngineSource, timings: ConcivTimings['engine']): Pick<EngineContext, 'engine' | 'connect'> {
  if (source.kind === 'bound') {
    const bound: PlatformEngine = {
      kind: 'bound',
      apiBase: source.binding.apiBase,
      connection: source.binding.connection,
    }
    return {engine: () => bound, connect: undefined}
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
    const {engine, connect} = openEngine(platform.engine, platform.timings?.engine)
    const first = untrack(engine)
    const bound = boundEngine(engine)
    const session = {read: (): string | null => null}
    const client = makeEngineRpcClient(
      first.kind === 'bound' ? callsOnceConnected(() => (bound() ?? first).connection) : () => bound()?.connection,
      () => session.read(),
    )
    return {engine, connect, client, session}
  },
})
