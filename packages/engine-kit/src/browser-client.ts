import {
  makeBrowserEngineConnection,
  makeEngineRpcClient,
  type EngineClient,
  type RpcClientContext,
} from '@conciv/client'

export type BrowserClient = {rpc: EngineClient; close: () => void}

export function browserClient(
  apiBase: string,
  options: {token?: string; context?: RpcClientContext} = {},
): BrowserClient {
  const connection = makeBrowserEngineConnection(apiBase, {token: options.token})
  return {
    rpc: makeEngineRpcClient(() => connection, options.context),
    close: connection.dispose,
  }
}
