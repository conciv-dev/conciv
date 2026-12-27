import type {Accessor} from 'solid-js'
import {createStore} from 'solid-js/store'
import {
  makeBrowserEngineConnection,
  normalizeApiBase,
  type BrowserEngineConnection,
  type BrowserEngineConnectionOptions,
} from '@conciv/client'
import type {ConnectedEngine} from './platform.js'

type BrowserEngine = {
  readonly engine: Accessor<ConnectedEngine | undefined>
  readonly connect: (apiBase: string, token: string | undefined) => void
  readonly dispose: () => void
}

type BrowserEngineOptions = Omit<BrowserEngineConnectionOptions, 'token'> & {
  readonly apiBase: string | undefined
}

function enteredApiBase(apiBase: string): string {
  return apiBase === '' ? '' : normalizeApiBase(apiBase)
}

export function createBrowserEngine(options: BrowserEngineOptions): BrowserEngine {
  const held: {connection: BrowserEngineConnection | undefined} = {connection: undefined}
  const open = (apiBase: string, token: string | undefined): ConnectedEngine => {
    held.connection?.dispose()
    const tokenSource = token === undefined ? options.tokenSource : undefined
    const connection = makeBrowserEngineConnection(apiBase, {
      token,
      tokenSource,
      timings: options.timings,
      page: options.page,
    })
    held.connection = connection
    return {apiBase, connection}
  }
  const current: {engine: ConnectedEngine | undefined} = {
    engine: options.apiBase === undefined ? undefined : open(enteredApiBase(options.apiBase), undefined),
  }
  const [changes, setChanges] = createStore({count: 0})
  return {
    engine: () => {
      void changes.count
      return current.engine
    },
    connect: (apiBase, token) => {
      current.engine = open(apiBase, token)
      setChanges('count', (count) => count + 1)
    },
    dispose: () => {
      held.connection?.dispose()
      held.connection = undefined
    },
  }
}
