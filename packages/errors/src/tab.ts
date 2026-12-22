import {defineErrorCatalog} from 'evlog'

export const TABS_LIST_TOOLS = '(browser_tabs.list in the chat, list_tabs over MCP)'

export const tabErrors = /* @__PURE__ */ defineErrorCatalog('tab', {
  NOT_CLAIMED: {
    message: ({name}: {name: string}) => `the browser tab lock ${name} could not be requested`,
    why: 'The browser refused the Web Lock request.',
    fix: 'Nothing to do: the widget keeps the id without the lock.',
  },
  NOT_REPORTED: {
    message: 'The page change could not be reported to the engine.',
    why: 'The engine refused or never answered the tabs.state write that carries the page.',
    fix: 'Nothing to do: the widget reports the page again on its next change.',
  },
  NOT_OPEN: {
    status: 503,
    message: 'The browser tab is not open on this engine.',
    why: 'The tab closed, or it is open on another engine.',
    fix: 'Open the tab on this engine and try again.',
  },
  NONE_OPEN: {
    status: 409,
    message: 'No browser tab is open.',
    why: 'The call runs in a browser tab, and no page with the conciv panel is connected.',
    fix: `Ask the user to open the page with the conciv panel and wait for it to connect, then list the tabs ${TABS_LIST_TOOLS}. Repeating the call while no tab is open will not help.`,
  },
  UNKNOWN: {
    status: 404,
    message: ({tabId}: {tabId: string}) => `The browser tab ${tabId} is not open.`,
    why: 'The tab id names no open browser tab.',
    fix: `List the tabs ${TABS_LIST_TOOLS} and pass an exact returned id as tabId, or leave tabId out. Never pass an element ref as tabId.`,
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    tab: typeof tabErrors
  }
}
