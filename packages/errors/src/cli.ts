import {defineErrorCatalog} from 'evlog'
import {WORK_IN_CONCIV} from './ai.js'

const SILENT_HINT =
  'a dev server still starting answers once it is ready; run the command again, or restart the dev server if it stays silent.'

export const cliErrors = /* @__PURE__ */ defineErrorCatalog('cli', {
  ARGUMENT_MISSING: {
    status: 400,
    message: ({argument, about}: {argument: string; about: string}) => `${argument}: missing; pass ${about}`,
    fix: 'run the command with --help to see the arguments it accepts',
  },
  ARGUMENT_INVALID: {
    status: 400,
    message: ({argument, about}: {argument: string; about: string}) => `${argument}: not accepted; pass ${about}`,
    fix: 'run the command with --help to see the arguments it accepts',
  },
  ARGUMENT_NEEDED: {
    status: 400,
    message: ({argument, about}: {argument: string; about: string}) => `${argument}: pass ${about}`,
    fix: 'run the command with --help to see the arguments it accepts',
  },
  ARGUMENTS_INVALID: {
    status: 400,
    message: ({problems}: {problems: string}) => problems,
    fix: 'run the command with --help to see the arguments it accepts',
  },
  COMMAND_MISSING: {
    status: 400,
    message: ({command}: {command: string}) => `No command given for ${command}.`,
    fix: 'run the command with --help to list its commands',
  },
  METHOD_UNSUPPORTED: {
    status: 400,
    message: ({command, method}: {command: string; method: string}) => `${command} does not support --${method}.`,
    fix: 'run the command with --help to list its commands',
  },
  ARGUMENT_UNEXPECTED: {
    status: 400,
    message: ({command, token}: {command: string; token: string}) => `Unexpected argument '${token}' for ${command}.`,
    fix: 'run the command with --help to see the arguments it accepts',
  },
  COMMAND_UNKNOWN: {
    status: 400,
    message: ({command, token, suggestion}: {command: string; token: string; suggestion: string}) =>
      `Unknown command '${token}' for ${command}.${suggestion}`,
    fix: 'run the command with --help to list its commands',
  },
  FLAG_UNKNOWN: {
    status: 400,
    message: ({command, token, suggestion}: {command: string; token: string; suggestion: string}) =>
      `Unknown flag ${token} for ${command}.${suggestion}`,
    fix: 'run the command with --help to see the arguments it accepts',
  },
  FLAG_IS_ARGUMENT: {
    status: 400,
    message: ({command, argument}: {command: string; argument: string}) =>
      `${argument} is a positional argument of ${command}, not a flag.`,
    fix: 'pass it without the leading dashes',
  },
  INIT_REFUSED: {status: 409, message: ({reason}: {reason: string}) => reason, fix: 'nothing was written'},
  HUB_REFUSED: {status: 409, message: 'the agent hub refused the change'},
  DATA_NOT_JSON: {
    status: 400,
    message: ({given}: {given: string}) => `--data is not JSON: ${given}`,
    fix: `pass the method's input as JSON, for example --data '{}'`,
  },
  SESSION_ID_INVALID: {
    status: 400,
    message: ({raw}: {raw: string}) => `CONCIV_SESSION_ID is not a conciv session id: "${raw}"`,
    fix: 'Unset it, or set it to the ses_… id the engine handed your terminal.',
  },
  TAB_REPEATED: {
    status: 400,
    message: '--tab was given more than once with different tab ids.',
    fix: 'pass --tab once.',
  },
  NO_ENGINE_STATE: {
    status: 404,
    message: 'no conciv engine state found here or in any parent directory',
    fix: 'run this inside a project that has run the conciv dev server (it writes .conciv/server.json)',
  },
  NO_ENGINE_TOKEN: {
    status: 409,
    message: 'the conciv engine state holds no engine token',
    fix: 'restart the conciv dev server so it rewrites .conciv/server.json',
  },
  NO_TRUSTED_BROWSER: {
    status: 404,
    message: ({id}: {id: string}) => `no trusted browser has the id "${id}"`,
    fix: 'run `conciv auth revoke` without an id to list the trusted browsers',
  },
  NO_ENGINE_ANSWERED: {
    status: 404,
    message: ({silent}: {silent: string}) => `no conciv dev server answered: ${silent}.`,
    fix: SILENT_HINT,
  },
  NO_ENGINE_FOR_TAB: {
    status: 404,
    message: ({home}: {home: string}) =>
      `no conciv dev server is running; start one and open its page (conciv home folder read: ${home}).`,
    fix: 'start the dev server of a project set up with conciv init, open its page, then run the command again.',
  },
  TAB_ON_MANY_ENGINES: {
    status: 409,
    message: ({tab, count, roots}: {tab: string; count: number; roots: string}) =>
      `tab ${tab} is open in ${count} running conciv dev servers: ${roots}.`,
    fix: 'stop all but one of them, or reload the page so only one server holds the tab.',
  },
  TAB_NOT_FOUND: {
    status: 404,
    message: ({tab, silent}: {tab: string; silent: string}) => `cannot find tab ${tab}: ${silent}.`,
    fix: SILENT_HINT,
  },
  TAB_NOT_OPEN: {
    status: 404,
    message: ({tab, count, unanswered}: {tab: string; count: number; unanswered: string}) =>
      `tab ${tab} is not open in any of the ${count} running conciv dev servers${unanswered}.`,
    fix: 'conciv tools tabs lists the open tabs; open the page again if it was closed.',
  },
  TAB_TO_PICK: {
    status: 409,
    message: ({count, tabs}: {count: number; tabs: string}) =>
      `${count} conciv tabs are open for this project: ${tabs}; pass --tab with the id of the one to act in.`,
    fix: 'conciv tools tabs lists each tab with its page and session.',
  },
  NO_TAB_OPEN: {
    status: 404,
    message: ({next}: {next: string}) => `no conciv tab is open for this project: ${next}`,
    fix: 'once the page is signed in, run the command again; conciv tools tabs lists the open tabs.',
  },
  OFFLINE: {
    status: 404,
    message: ({host}: {host: string}) => `No conciv dev server on ${host}.`,
    fix: "Start your app (pnpm dev). conciv reads the engine port from .conciv/server.json; CONCIV_PORT=<engine port> overrides it (this is the conciv engine port, not Vite's).",
  },
  RPC_REJECTED: {status: 400, message: 'the conciv engine refused the call'},
  TAB_ON_TWO_ENGINES: {
    status: 409,
    message: ({tab, first, second}: {tab: string; first: string; second: string}) =>
      `tab ${tab} is open on two conciv engines (${first} and ${second}); ask the user to close one of the browser tabs`,
  },
  TAB_LOOKUP_FAILED: {
    status: 502,
    message: ({tab, named}: {tab: string; named: string}) =>
      `could not tell whether tab ${tab} is open: no engine the hub reached has it, and these could not be asked: ${named}`,
    why: 'No engine the hub reached has the tab, and at least one engine could not be asked, so the tab may be open there.',
    fix: 'Check that dev server, then call list_tabs again.',
  },
  TAB_NEEDED: {
    status: 409,
    message: ({roots}: {roots: string}) =>
      `more than one conciv dev server is running (${roots}); call list_tabs and pass the tab to act in`,
    why: 'A call with no tab runs outside any tab, and with several dev servers the hub cannot pick one.',
    fix: 'Call list_tabs and pass one of its tabs as tab.',
  },
  HUB_TAB_NOT_OPEN: {
    status: 404,
    message: ({tab}: {tab: string}) =>
      `TAB_NOT_OPEN: tab ${tab} is not open; call list_tabs: it lists the open tabs, and when none is open it answers with a sign-in link to open as the page's URL in your own browser. ${WORK_IN_CONCIV}`,
  },
  NO_HANDLER: {status: 500, message: ({route}: {route: string}) => `the route ${route} has no handler`},
  EMPTY_CATALOG: {status: 500, message: 'the registry catalog returned no data'},
  NO_ENGINE_RUNNING: {
    status: 503,
    message: ({home}: {home: string}) =>
      `no conciv dev server is running; start the project's dev server (its dev script, for example pnpm dev), then list the tabs again: with no page open, the list answers with a sign-in link to open as the page's URL in your own browser. ${WORK_IN_CONCIV} (conciv home folder read: ${home})`,
  },
  HOME_UNREADABLE: {
    status: 500,
    message: ({home, reason}: {home: string; reason: string}) =>
      `cannot read the conciv home folder ${home}: ${reason}`,
  },
  CALL_FAILED: {
    status: 502,
    message: ({root, reason}: {root: string; reason: string}) =>
      `the call failed on the conciv engine at ${root} (${reason}); it was not sent again, since it may already have acted on a page`,
  },
  CALL_RESENT_FAILED: {
    status: 502,
    message: ({root, reason}: {root: string; reason: string}) =>
      `the call failed on the conciv engine at ${root} (${reason}); its first attempt never reached the engine, so it was sent once more, and that failed too`,
    why: 'The engine refused the connection or the token twice in a row: it is stopped, restarting, or another engine took its place.',
    fix: 'Check that the dev server is running, then call list_tabs and try again.',
  },
  NO_USABLE_RUNNER: {
    status: 503,
    message: ({named}: {named: string}) => `no conciv dev server this hub can use is running: ${named}`,
  },
  HUB_TOOL_UNKNOWN: {
    status: 404,
    message: ({name}: {name: string}) => `conciv has no tool ${name}`,
    why: 'The hub offers only list_tabs, execute_typescript, discover_tools and wait_jobs.',
    fix: 'Call one of the four tools the hub lists; reach any other capability through execute_typescript.',
  },
  HUB_TAB_INVALID: {
    status: 400,
    message: 'tab must be the id of a tab list_tabs listed',
    why: 'The call passed a tab that is not a conciv tab id.',
    fix: 'Call list_tabs and pass the tab of one of its rows.',
  },
  NO_MCP_URL: {
    status: 503,
    message: ({root}: {root: string}) =>
      `the conciv engine at ${root} records no MCP address; upgrade its @conciv packages`,
  },
  MCP_NOT_LOOPBACK: {
    status: 503,
    message: ({root}: {root: string}) =>
      `the conciv engine at ${root} records an MCP address that is not on this machine; the hub refuses to send to it`,
  },
  HUB_PROTOCOL_NEWER: {
    status: 503,
    message: ({engine, hub, agent}: {engine: number; hub: number; agent: string}) =>
      `the engine speaks hub protocol ${engine} and this hub speaks ${hub}; run \`npx @conciv/cli mcp connect ${agent}\`, which installs the latest hub, then restart your agent`,
  },
  NO_INSTALL_COMMAND: {status: 500, message: ({name}: {name: string}) => `nypm planned no command to add ${name}`},
  INSTALL_FAILED: {
    status: 500,
    message: ({command, output}: {command: string; output: string}) => `\`${command}\` failed.\n${output}`,
  },
  EMPTY_DLX_COMMAND: {
    status: 500,
    message: ({line}: {line: string}) => `nypm dlxCommand returned an empty command: ${line}`,
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    cli: typeof cliErrors
  }
}
