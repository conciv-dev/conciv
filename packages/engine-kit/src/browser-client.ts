import {makeBrowserEngineConnection, makeEngineRpcClient, type EngineClient, type PageSource} from '@conciv/client'

export type BrowserClient = {rpc: EngineClient; present: (page: PageSource) => () => void; close: () => void}

export function browserClient(apiBase: string, options: {token?: string; session?: () => string} = {}): BrowserClient {
  const connection = makeBrowserEngineConnection(apiBase, {token: options.token})
  return {
    rpc: makeEngineRpcClient(() => connection, {session: options.session}),
    present: connection.present,
    close: connection.dispose,
  }
}
