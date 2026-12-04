import {defineErrorCatalog} from 'evlog'

export const terminalErrors = /* @__PURE__ */ defineErrorCatalog('terminal', {
  OPEN_FAILED: {
    message: 'Couldn’t open the terminal.',
    why: 'The engine did not start a terminal for this session.',
    fix: 'Check that the engine is still running, then press Retry.',
  },
  FONT_UNAVAILABLE: {
    message: 'The terminal font did not load.',
    why: 'The mono font could not be resolved or did not load in time, so the terminal draws in the plain monospace font.',
    fix: 'Check that the page can load the mono font, then reopen the terminal.',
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
    terminal: typeof terminalErrors
  }
}
