import type {Layer} from 'effect'
import {makeBrowserEngineConnection, makeEngineRpcClient, type EngineClient} from '@conciv/client'

export type BrowserClient = {rpc: EngineClient; close: () => void}

export function browserClient(
  apiBase: string,
  options: {token?: string; session?: () => string; logLayer: Layer.Layer<never>},
): BrowserClient {
  const connection = makeBrowserEngineConnection(apiBase, {token: options.token, logLayer: options.logLayer})
  return {rpc: makeEngineRpcClient(() => connection, options.session), close: connection.dispose}
}
