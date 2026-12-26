import {defineErrorCatalog} from 'evlog'

export const coreErrors = /* @__PURE__ */ defineErrorCatalog('core', {
  INVALID_DURABLE_EVENT: {
    message: ({type, reason}: {type: string; reason: string}) => `Invalid durable event ${type}: ${reason}`,
  },
  CREDENTIAL_STORE_FAILED: {
    message: ({operation}: {operation: string}) => `The engine could not ${operation}`,
    fix: 'Check the engine log for the affected credential or database error',
  },
  INTEGRATION_ENV_FAILED: {
    message: ({name}: {name: string}) => `The integration could not read the environment variable ${name}`,
    fix: 'Check the environment used by the engine',
  },
  RPC_ALREADY_REGISTERED: {
    message: ({id, owner, plugin}: {id: string; owner: string; plugin: string}) =>
      `Plugin ${plugin} cannot register RPC ${id} because plugin ${owner} already owns it`,
    fix: 'Give each plugin a distinct RPC id',
  },
  RPC_UNKNOWN_EVENT: {
    status: 404,
    message: ({event}: {event: string}) => `Unknown RPC event: ${event}`,
    fix: 'Declare the event in the rpc definition before you emit or subscribe to it.',
  },
  RPC_INPUT_INVALID: {
    status: 400,
    message: ({issues}: {issues: string}) => issues,
  },
  RPC_UNDECLARED_ERROR: {
    message: ({type}: {type: string}) => `Undeclared RPC error: ${type}`,
    fix: 'List the error type in the method errors of the rpc definition.',
  },
  RPC_DECLARED_ERROR: {
    message: ({type}: {type: string}) => `RPC error ${type}`,
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    core: typeof coreErrors
  }
}
