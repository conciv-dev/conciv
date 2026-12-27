import {defineErrorCatalog} from 'evlog'

export const SECRET_REFUSAL = 'looks like a secret, so code mode refuses to run it'

const AUTHORIZE_PAGE =
  'if you can drive a browser, run `conciv auth link <that page url> --json` for a one-time link, which expires, and open it yourself to get a page of your own; otherwise ask the user to enter, in that page, the 6-digit code printed in the terminal running the dev server, or to open the Link line printed there. Then call list_tabs again.'

export const NO_PAGE_OPEN_GUIDANCE =
  'Open a page yourself, if you can drive a browser: `conciv auth link <address> --json` mints a one-time link, which expires, and opening the bare address instead leaves the page unauthorized, which nothing can act in. Or ask the user to open the app, which is the way when you need the page they are looking at. Then list the browser tabs again and name the page to act in. A tool that needs no page runs in this call already, so a pageless call needs none of this.'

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
  ENGINE_STOPPED: {
    status: 503,
    message: ({name}: {name: string}) =>
      `The call to tool "${name}" was ended: the conciv engine stopped; call again once it is back.`,
    why: 'The engine ends every running call before it closes its connections, so a caller is answered instead of waiting out its own request timeout.',
    fix: 'Call the tool again once the engine is back.',
  },
  NO_PAGE_OPEN: {
    status: 409,
    message: ({root, address}: {root: string; address: string | null}) =>
      [
        `The conciv dev server of ${root} is running, and no browser page of it is open.`,
        address === null ? 'It cannot name an address to open the app at.' : `Open the app at ${address}.`,
      ].join(' '),
    why: 'The call needs a browser page and the dev server holds none: no page has connected its widget to it.',
    fix: NO_PAGE_OPEN_GUIDANCE,
  },
  CATALOG_NOT_CALLABLE: {
    status: 500,
    message: ({name}: {name: string}) =>
      `${name} cannot run from the engine's tool list: that list names no session to run it in`,
    why: 'The engine-wide tool list describes the tools an agent can reach; a call runs through a session.',
    fix: 'Call the tool through execute_typescript or by its own name, which run it in a session.',
  },
  TAB_NOT_NAMED: {
    status: 409,
    message: ({tabs}: {tabs: string}) =>
      `This call names no browser page and did not come from one, so it has no tab to act in. Name one of the pages open on this dev server: ${tabs}.`,
    why: 'A tool that acts on a page takes the id of that page, and neither the input nor the call carried one.',
    fix: 'Pass one of those ids as tabId.',
  },
  TAB_NOT_OPEN: {
    status: 404,
    message: ({tab, root}: {tab: string; root?: string}) =>
      `tab ${tab} is not open on ${root === undefined ? 'this engine' : `the conciv dev server of ${root}`}; call list_tabs`,
    why: 'The tab closed, or it is open on another engine.',
    fix: 'Call list_tabs and pass the id of an open tab.',
  },
  TAB_NOT_AUTHORIZED: {
    status: 403,
    message: ({href}: {href: string}) =>
      `the page ${href} is not authorized on this engine yet, so nothing can act in it: ${AUTHORIZE_PAGE}`,
    why: 'The page runs the conciv widget but has not paired with its dev server: the widget waits for the code the dev server printed.',
    fix: AUTHORIZE_PAGE,
  },
  SESSION_NOT_YOURS: {
    status: 403,
    message: ({session}: {session: string}) =>
      `session ${session} is not yours to act in: a call acts in its own session; leave session out`,
    why: 'A caller bound to a conciv session acts only in that session, and only the conciv hub names a session to act in.',
    fix: 'Leave session out to act in your own session.',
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
      `${name} is not available in session ${session}; call discover_tools with the same session and tab to see what it has`,
    why: 'The session has no such capability, or its permission rules forbid it.',
    fix: 'Call discover_tools with the same session and tab, then use a capability it lists.',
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
  MCP_SERVER_MISSING: {
    status: 424,
    message: ({server}: {server: string}) =>
      `The agent did not get the MCP server "${server}" that a plugin declared for it, so none of that server's tools reached this run.`,
    why: "conciv passes a declared server to the agent's CLI, which owns the connection and its authorization. The CLI started the run with no tool from that server, so it did not connect it: most often it has no saved authorization for a server of that exact name and headers.",
    fix: 'Authorize that server in the agent CLI itself (in Claude Code, `/mcp`), or turn its declaration off in the plugin that declares it.',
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
