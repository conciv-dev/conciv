import {defineErrorCatalog} from 'evlog'

export const serveErrors = /* @__PURE__ */ defineErrorCatalog('serve', {
  LISTEN_FAILED: {
    status: 500,
    message: ({port}: {port: number}) => `the engine could not listen on local port ${port}`,
    why: 'the local HTTP server could not bind its loopback socket',
    fix: 'check that the port is available and the process can listen on loopback',
  },
  CLOSE_FAILED: {
    status: 500,
    message: 'the engine could not close the local HTTP server',
    why: 'the server reported a failure during shutdown',
    fix: 'check the underlying socket error and verify that the server released its port',
  },
  SPLIT_ADAPTER: {
    message:
      'the rpc websocket upgrade was refused by the hono node-server adapter: the upgradeWebSocket passed to rpcWebsocketRoute comes from a different @hono/node-server module instance than the running server.',
    fix: 'Import upgradeWebSocket from @conciv/serve so both come from one instance.',
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    serve: typeof serveErrors
  }
}
