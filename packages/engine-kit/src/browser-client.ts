import {makeBrowserEngineConnection, makeEngineRpcClient, type EngineClient} from '@conciv/client'
import type {BrowserTabId} from '@conciv/types/chat-types'

export type BrowserClient = {rpc: EngineClient; close: () => void}

export function browserClient(
  apiBase: string,
  options: {token?: string; session?: () => string; tab?: () => BrowserTabId} = {},
): BrowserClient {
  const connection = makeBrowserEngineConnection(apiBase, {token: options.token})
  return {
    rpc: makeEngineRpcClient(() => connection, {session: options.session, tab: options.tab}),
    close: connection.dispose,
  }
}
