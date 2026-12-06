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
  NONE_OPEN: {
    status: 409,
    message: 'No browser tab of this session is open.',
    why: 'The call runs in a browser tab, and no page with the conciv panel is connected to this session.',
    fix: 'Ask the user to open the page with the conciv panel and wait for it to connect, then call browser_tabs.list. Repeating the call while no tab is open will not help.',
  },
  UNKNOWN: {
    status: 404,
    message: ({tabId}: {tabId: string}) => `The browser tab ${tabId} is closed or does not belong to this session.`,
    why: 'The tab id names no open browser tab of this session.',
    fix: 'Call browser_tabs.list and pass an exact returned id as tabId, or leave tabId out. Never pass an element ref as tabId.',
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    tab: typeof tabErrors
  }
}
