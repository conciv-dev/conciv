import {defineErrorCatalog} from 'evlog'

export const tryItErrors = /* @__PURE__ */ defineErrorCatalog('tryIt', {
  PROBE_FAILED: {
    message: ({port}: {port: number}) => `No conciv engine answered on port ${port}`,
  },
  PROBE_SILENT: {
    message: 'No local conciv engine answered',
    why: 'No engine is running on this machine, or it is still starting.',
    fix: 'Start the engine with the npx command shown in the panel, then wait for it to answer.',
  },
  PERMISSION_UNSUPPORTED: {
    message: 'This browser cannot report the local network access permission',
  },
  CONNECT_MISSING: {
    message: 'No try-it connect provider above this view',
    why: 'A view read the connect state outside the cover that provides it.',
    fix: 'Render the view inside ConnectProvider.',
  },
})

export function causeFrom(
  thrown: unknown,
  internal?: Record<string, unknown>,
): {cause: Error; internal?: Record<string, unknown>} | {internal: Record<string, unknown>} {
  return thrown instanceof Error ? {cause: thrown, internal} : {internal: {...internal, thrown}}
}

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    tryIt: typeof tryItErrors
  }
}
