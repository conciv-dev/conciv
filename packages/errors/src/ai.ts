import {defineErrorCatalog} from 'evlog'

export const SECRET_REFUSAL = 'looks like a secret, so code mode refuses to run it'

const SIGN_IN_LINK =
  "The link is the page's URL with a one-time sign-in code in its fragment; the code works once and expires within 5 minutes."

const OWN_BROWSER =
  'your own browser tool, one that stays open between calls (a Playwright MCP server or playwright-cli, not a one-off script, which closes the browser when it exits), and use it only to open the page; with no such tool, give the link to the user to open'

export const WORK_IN_CONCIV =
  "Once it is signed in, do everything in it through conciv, the app's own login included: page_snapshot, then page_fill_form, page_click and page_wait, and check the result there."

export const aiErrors = /* @__PURE__ */ defineErrorCatalog('ai', {
  APPROVAL_DENIED: {
    status: 403,
    message: ({name}: {name: string}) =>
      `The user denied running tool "${name}". Do not retry it; continue without it.`,
    why: 'The user answered the permission card with a refusal.',
  },
  TOOL_FAILED: {
    message: 'The tool failed',
  },
  TOOL_STOPPED: {
    message: ({name}: {name: string}) =>
      `The call to tool "${name}" was stopped before it finished: the program or the agent that made it stopped waiting for it.`,
    why: 'The caller went away first, for example an outside agent whose request timed out while the call waited for approval.',
  },
  NO_TAB: {
    status: 409,
    message:
      "pass tab to execute_typescript: call list_tabs and pass the id of an open tab; when no tab is open, list_tabs answers with a sign-in link to open as the page's URL in your own browser",
    why: 'An outside run has no tab, and this capability works on the page of one.',
    fix: 'Call list_tabs, then pass the id of an open tab as tab to execute_typescript; with none open, open the sign-in link list_tabs gives first.',
  },
  TAB_NOT_OPEN: {
    status: 404,
    message: ({tab}: {tab: string}) => `tab ${tab} is not open on this engine; call list_tabs`,
    why: 'The tab closed, or it is open on another engine.',
    fix: 'Call list_tabs and pass the id of an open tab.',
  },
  TAB_CLOSED: {
    status: 404,
    message: ({tab, closedAt}: {tab: string; closedAt: string}) =>
      `tab ${tab} closed at ${closedAt}: its page was closed or left the app; call list_tabs and pass the id of an open tab`,
    why: 'The browser tab closed; a reload or a session switch keeps its id, so it does not come back by itself.',
    fix: 'Call list_tabs and pass the id of an open tab; wait_jobs with this tab still returns the jobs you started in it.',
  },
  TAB_NOT_AUTHORIZED: {
    status: 403,
    message: ({tab, href, authorize}: {tab: string; href: string; authorize: string}) =>
      `tab ${tab} (${href}) is not signed in to this engine yet, so nothing can act in it: ${authorize}`,
    why: 'The page runs the conciv widget but has not signed in to its dev server yet.',
    fix: 'Open the sign-in link list_tabs gives for the tab in a new tab of that browser, then call list_tabs again.',
  },
  SIGN_IN_AGENT_PAGE: {
    status: 403,
    message: ({signInLink}: {signInLink: string}) =>
      `this page is in a browser an agent opened (opener agent): open ${signInLink} in a new tab of that same browser; the waiting page signs in with it and keeps its tab id. Then call list_tabs again and keep working in the waiting page's tab. ${SIGN_IN_LINK} ${WORK_IN_CONCIV}`,
  },
  SIGN_IN_USER_PAGE: {
    status: 403,
    message: ({signInLink}: {signInLink: string}) =>
      `this page is in the user's own browser (opener user): give the user ${signInLink} to open in a new tab of that same browser; their waiting tab signs in with it. Then call list_tabs again; do not open a browser of your own while the user's tab waits. ${SIGN_IN_LINK} ${WORK_IN_CONCIV}`,
  },
  NO_PAGE_OPEN: {
    status: 404,
    message: ({signInLink}: {signInLink: string}) =>
      `no page running the conciv widget is open. Open ${signInLink} as the page's URL in ${OWN_BROWSER}. Then call list_tabs again: the page is listed, with opener agent when your browser tool opened it. ${SIGN_IN_LINK} ${WORK_IN_CONCIV}`,
  },
  NO_PAGE_OPEN_NO_URL: {
    status: 404,
    message: ({root}: {root: string}) =>
      `no page running the conciv widget is open, and this dev server did not report its URL. In ${root}, run \`npx @conciv/cli auth link <the URL of the app's page>\`; it prints a sign-in link. Open that link as the page's URL in ${OWN_BROWSER}. Then call list_tabs again. ${SIGN_IN_LINK} ${WORK_IN_CONCIV}`,
  },
  TAB_NOT_YOURS: {
    status: 403,
    message: ({tab}: {tab: string}) =>
      `tab ${tab} is not yours to act in: a call acts in its own session; leave tab out`,
    why: 'A caller bound to a conciv session acts only in that session, and only the conciv hub names a tab to act in.',
    fix: 'Leave tab out to act in your own session.',
  },
  TOOL_SCHEMA_UNREADABLE: {
    status: 500,
    message: ({tool, reason}: {tool: string; reason: string}) =>
      `tool ${tool} is left out of the tool list: its schema cannot be read (${reason})`,
    why: 'Its input or output schema cannot be turned into JSON Schema or a TypeScript signature.',
    fix: 'Fix the schema the tool declares.',
  },
  TOOL_NOT_BINDABLE: {
    status: 500,
    message: ({tool, reason}: {tool: string; reason: string}) =>
      `tool ${tool} is left out of the sandbox: its function cannot be built (${reason})`,
    why: 'The sandbox calls each capability as an external_<name> function, and this name does not make one.',
    fix: 'Give the tool a name of letters, digits and _.',
  },
  TOOL_NOT_IN_SESSION: {
    status: 404,
    message: ({name, session}: {name: string; session: string}) =>
      `${name} is not available in tab ${session}; call discover_tools with tab ${session} to see what it has`,
    why: "The tab's session has no such capability, or its permission rules forbid it.",
    fix: 'Call discover_tools with the same tab, then use a capability it lists.',
  },
  SECRET_PARAMETER: {
    status: 400,
    message: ({tool, parameter}: {tool: string; parameter: string}) =>
      `"${tool}" takes "${parameter}", which ${SECRET_REFUSAL}`,
    why: 'A value code mode would pass to this tool looks like a key or a token.',
    fix: 'Call the tool directly instead of from code mode.',
  },
  SECRET_REFUSED: {
    status: 400,
    message: `code mode refused to run a value that ${SECRET_REFUSAL}`,
    why: 'A value the code would pass to a tool looks like a key or a token.',
    fix: 'Call the tool directly instead of from code mode.',
  },
  SCHEMA_INVALID: {
    status: 400,
    message: ({failure, reason}: {failure: string; reason: string}) => `${failure}: ${reason}`,
  },
  CODE_MODE_UNAVAILABLE: {
    message: 'the code mode tool has no execute',
  },
  UI_TOOL_UNAVAILABLE: {
    message: 'conciv_ui: server tool has no execute',
  },
  TOOL_SERVER_NO_PORT: {
    message: 'the tool bridge has no port',
  },
  RUN_NOT_STORED: {
    message: ({runId}: {runId: string}) => `run ${runId} was not stored`,
  },
  RUN_NOT_IN_SESSION: {
    status: 404,
    message: ({runId, sessionId}: {runId: string; sessionId: string}) =>
      `run ${runId} is not a run of session ${sessionId}`,
  },
  ATTACHMENT_URI_UNSUPPORTED: {
    status: 400,
    message: ({uri}: {uri: string}) => `Unsupported attachment URI: ${uri}`,
    fix: 'Attach the file again; only base64 data URIs are accepted.',
  },
  ATTACHMENT_INVALID: {
    status: 400,
    message: ({mimeType}: {mimeType: string}) => `Invalid attachment data: ${mimeType}`,
    fix: 'Attach an image or a document the model can read.',
  },
  HARNESS_LOGGED_OUT: {
    status: 401,
    message: 'The agent is not logged in',
    fix: 'Log in to the agent CLI, then send the message again.',
  },
  MESSAGE_EMPTY: {
    status: 400,
    message: 'the message is empty',
    fix: 'Type a message or attach a file before sending.',
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    ai: typeof aiErrors
  }
}
