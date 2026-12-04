import {defineErrorCatalog} from 'evlog'

export const tabErrors = /* @__PURE__ */ defineErrorCatalog('tab', {
  OTHER_LOCATION: {
    status: 503,
    message: 'Session belongs to another location.',
    why: 'The session was started in another project folder than this engine serves.',
    fix: 'Open the tab on the engine that serves the session folder.',
  },
  NOT_CLAIMED: {
    message: ({name}: {name: string}) => `the browser tab lock ${name} could not be requested`,
    why: 'The browser refused the Web Lock request.',
    fix: 'Nothing to do: the widget keeps the id without the lock.',
  },
  NOT_OPEN: {
    status: 503,
    message: 'The browser tab is not open on this engine.',
    why: 'The tab closed, or it is open on another engine.',
    fix: 'Open the tab on this engine and try again.',
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    tab: typeof tabErrors
  }
}
