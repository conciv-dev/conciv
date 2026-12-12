export const WS_MAX_PAYLOAD_BYTES = 16 * 1024 * 1024
export const WS_PAYLOAD_MARGIN_BYTES = 512 * 1024
export const WS_RPC_PAYLOAD_BUDGET_BYTES = WS_MAX_PAYLOAD_BYTES - WS_PAYLOAD_MARGIN_BYTES

export const CONCIV_VERSION_HEADER = 'x-conciv-version'

export const RPC_WS_PATH = '/rpc-ws'

export const CONCIV_AUTH_TOKEN_QUERY_PARAM = 'conciv_auth_token'

export function engineMcpUrl(origin: string, token: string): string {
  const url = new URL('/api/mcp', origin)
  url.searchParams.set(CONCIV_AUTH_TOKEN_QUERY_PARAM, token)
  return url.href
}

export type RpcHeaders = Readonly<Record<string, string | string[] | undefined>>

export type RpcSocketTrust = {
  allows: (path: readonly string[]) => boolean
  admit: (token: string) => boolean
  openedByAgent: () => boolean
}

export type RpcContext = {
  origin: string
  callerOrigin: string | null
  engineCaller: boolean
  headers: RpcHeaders
  clientVersion?: string
  socket?: RpcSocketTrust
  replied?: Promise<boolean>
}

export function rpcHeader(context: RpcContext, name: string): string | null {
  const value = context.headers[name]
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}
