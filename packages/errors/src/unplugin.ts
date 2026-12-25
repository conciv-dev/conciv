import {defineErrorCatalog} from 'evlog'

export const unpluginErrors = /* @__PURE__ */ defineErrorCatalog('unplugin', {
  ENGINE_START_FAILED: {message: 'conciv: the engine failed to start'},
  ENGINE_STOP_FAILED: {message: 'conciv: the engine failed to stop'},
  WIDGET_CLIENT_NOT_REWRITTEN: {
    message: ({port}: {port: number}) => `conciv: could not rewrite the widget client for port ${String(port)}`,
    why: 'The conciv state folder in the project could not be written.',
    fix: 'Check that the project folder is writable.',
  },
  ENGINE_NOT_STARTED: {
    message: 'the conciv engine has not started yet',
    fix: 'Wait for the dev server to finish starting, then try again.',
  },
  PACKAGE_FOLDER_NOT_FOUND: {message: 'conciv: the @conciv/unplugin package folder was not found'},
  INVALID_OPTIONS: {
    message: ({reason}: {reason: string}) => `conciv: CONCIV_OPTIONS is not a valid conciv config: ${reason}`,
    fix: 'Check the options passed to the conciv Next.js plugin.',
  },
  OPTIONS_NOT_JSON: {message: 'conciv: CONCIV_OPTIONS is not JSON'},
  PRELUDE_BUNDLE_NOT_BUILT: {
    message: ({file}: {file: string}) => `conciv: the prelude bundle ${file} was not built`,
    why: 'A published @conciv/unplugin ships this file, so a dist without it is a partial build of the package in a conciv checkout: the prelude comes from the second config in packages/unplugin/tsdown.config.ts, which a build that stopped early never reached.',
    fix: 'In a conciv checkout, run turbo run build --filter=@conciv/unplugin and restart the dev server. In an installed project, reinstall @conciv/it.',
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    unplugin: typeof unpluginErrors
  }
}
