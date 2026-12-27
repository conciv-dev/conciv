import {
  makeBrowserEngineConnection,
  makeEngineRpcClient,
  type EngineClient,
  type EngineTrust,
  type PageSource,
} from '@conciv/client'

export type BrowserClient = {rpc: EngineClient; trust: EngineTrust; close: () => void}

export function browserClient(
  apiBase: string,
  options: {token?: string; session?: () => string; page?: PageSource} = {},
): BrowserClient {
  const connection = makeBrowserEngineConnection(apiBase, {token: options.token, page: options.page})
  return {
    rpc: makeEngineRpcClient(() => connection, {session: options.session}),
    trust: connection.trust,
    close: connection.dispose,
  }
}
