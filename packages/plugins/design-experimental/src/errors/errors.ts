import {defineErrorCatalog} from 'evlog'

export const designErrors = /* @__PURE__ */ defineErrorCatalog('design-experimental', {
  SOURCE_UNREACHABLE: {
    status: 502,
    message: ({ref}: {ref: string}) => `the design at ${ref} could not be reached`,
    why: 'The Figma REST call failed, or the attached design was not readable.',
    fix: 'Check the Figma link, then call design_get again, or pass the design as a parsed value.',
  },
  PAYLOAD_UNHANDED: {
    status: 400,
    message: ({ref, missing, carried}: {ref: string; missing: string; carried: string}) =>
      `the design at ${ref} was handed in as Figma MCP answers carrying ${carried}, and ${missing} was not among them`,
    why: 'A design states where every node is laid out, and only get_metadata carries that, so answers handed in without it state names and classes with no node to put them on.',
    fix: 'Call get_metadata on the same file and node, and pass its answer in document beside the ones already there; unread names every call still missing in instead.',
  },
  DOCUMENT_UNHELD: {
    status: 400,
    message: ({frames}: {frames: string}) =>
      `the call asked for the design document this run holds for ${frames} and it holds none`,
    why: 'A run holds the document a call hands it in document, one per design frame, for as long as the engine serving it runs. Nothing was handed in for these frames in this session, or the engine was restarted since it was.',
    fix: 'Pass the answers again in document on this call; every later call of this run on the same frame can then pass recall: true instead of re-sending them.',
  },
  LINK_UNREAD: {
    status: 400,
    message: ({design, named}: {design: string; named: string}) =>
      `the design ${design} is a link no Figma frame can be read from: it names ${named}`,
    why: 'A design is either a file key, which names a design the store already holds, or a Figma URL, whose node-id names one frame. A link with no readable node names neither, and a node-id that names a canvas or the document root names a page rather than a frame: reading either would state a design the call never gave and pair the page against the whole document.',
    fix: 'Pass the Figma URL of the frame, with its node-id and no quotes around it: select the frame itself in Figma and copy its link, rather than the link of the page it sits on. Then call design_get again.',
  },
  ROUTE_UNNAMED: {
    status: 400,
    message: ({from}: {from: string}) => `a query of ${from} reads the rows of one route and the call named none`,
    why: 'Every table this tool answers from is filed under the route the pairing was made on, so a query of one names it. Only a query of what a design states reads no table and needs no route.',
    fix: 'Pass the route the page is served at, e.g. route: "/about-us", or the page it was paired on, e.g. page: {tab: "<tab id>", route: "/about-us"}, then call design_query again.',
  },
  NAMED_NO_FRAME: {
    status: 400,
    message: 'the call named no design frame to read the page against',
    why: 'A design target is one frame per width, so it names at least one Figma node; an empty list names none.',
    fix: 'Pass the Figma URL of the frame, or one URL per width the design states, then call design_get again.',
  },
  DESIGN_SOURCE_REFUSED: {
    status: 400,
    message: ({path, detail}: {path: string; detail: string}) =>
      `the design source the project named, ${path}, could not be used: ${detail}`,
    why: 'The designSource option names a file holding a Figma nodes document, and the file could not be read or its content is not a Figma nodes document shaped {nodes: {"<id>": {document: {…}}}}.',
    fix: 'Fix the designSource path in the conciv config, or save the Figma REST nodes document to that path as Figma emits it, then call design_get again.',
  },
  KEY_REFUSED: {
    status: 401,
    message: 'the saved Figma key was refused',
    why: 'The personal access token is missing, expired or scoped away from this file.',
    fix: 'Ask the user to save a fresh Figma personal access token in the design settings, then call design_get again.',
  },
  FIGMA_SIGN_IN: {
    status: 401,
    message: ({profile}: {profile: string}) => `Figma is not signed in in the browser profile at ${profile}`,
    why: 'The browser design source reads the editor, and the editor only opens for a signed-in session.',
    fix: 'Sign in to Figma in the window conciv left open, then call the tool again; the window is reused.',
  },
  FIGMA_SESSION_LOST: {
    status: 503,
    message: 'the Figma desktop server no longer holds the session conciv opened',
    why: 'Figma restarted, or its Dev Mode server dropped the session, so the session id conciv holds is unknown to it.',
    fix: 'conciv opens a new session and calls again by itself; if it keeps happening, check Figma is open with the file in Dev Mode.',
  },
  FIGMA_BOUNDED: {
    status: 504,
    message: ({call, ms}: {call: string; ms: number}) =>
      `the Figma desktop server did not answer ${call} inside the ${String(ms)}ms this design source bounds it to`,
    why: 'The Dev Mode server reads the open document on demand, and a file it has not read since Figma started takes far longer than the bound a single call can carry.',
    fix: 'Open the file in Figma and let it settle, then call design_get again; the answer says which design source it came from and what that design source could not read.',
  },
  UNPARSED: {
    message: ({file, detail}: {file: string; detail: string}) => `${file} could not be parsed: ${detail}`,
    why: 'The file is not valid JSX, or it uses syntax the stamper does not read.',
    fix: 'Fix the syntax error in the file, then call the tool again.',
  },
  ANSWER_REFUSED: {
    status: 500,
    message: ({tool, broke, wrote}: {tool: string; broke: string; wrote: string}) =>
      `${tool} built an answer its own output schema refuses, and ${wrote}: ${broke}`,
    why: 'The tool validates the answer it assembled itself, so a breach here is a defect in this plugin and not anything the call carried: no argument of the call can avoid it, and a retry re-renders the region and rewrites the same rows.',
    fix: 'Report this with the message above, which names the invariant that broke and the revision already on disk. Do not retry the call; the rows it names are written and a reader can reach them while the answer says it failed.',
  },
  ROUTE_UNRENDERED: {
    status: 409,
    message: ({tab, named, rendered}: {tab: string; named: string; rendered: string}) =>
      `the call names the route ${named} and the tab ${tab} is rendering ${rendered}`,
    why: 'A pairing is filed under the route it was measured on, and naming a route the tab is not on would file a measurement of the page that is open under a route this call never rendered. The tool reads the page the tab shows and never navigates it, so it refuses rather than recording a reading it did not take.',
    fix: "Navigate the tab to the route you mean and call again, or pass the route the tab is already on; the route a tab is on is in the page tool's own answer.",
  },
  PAGE_GONE: {
    status: 409,
    message: ({page}: {page: string}) => `the page ${page} is no longer open`,
    why: 'The tab closed, reloaded or navigated away while it was being measured.',
    fix: 'Ask the user to open the page again and wait for it to connect, then call design_check again.',
  },
  PAGE_UNANSWERED: {
    status: 504,
    message: ({page}: {page: string}) => `the page ${page} did not answer in time, so what it did is unknown`,
    why: 'The page was asked to measure or paint and no reply arrived inside the window the host allows a page call. The page may have done the whole of that work, part of it, or none, and nothing here establishes which: a tab that is still open and answering every other call reaches this the moment one reply is too slow, so it is not a statement that the tab closed.',
    fix: 'Inspect the page before repeating anything that changes it, and expect the tab to still be open. A large page is the ordinary cause: the reply window is the page plugin\u2019s pageReplyTimeoutMs option in the host config, and naming a region asks the page for less.',
  },
  CEL_PARSE: {
    status: 400,
    message: ({part, detail}: {part: string; detail: string}) =>
      `the ${part} expression could not be parsed: ${detail}`,
    why: 'The CEL expression is not valid, or it reaches past the limits the store sets on an expression.',
    fix: 'Fix the expression where the detail points, then call the tool again.',
  },
  UNKNOWN_COLUMN: {
    status: 400,
    message: ({from, column, columns}: {from: string; column: string; columns: string[]}) =>
      `unknown column "${column}" in where for ${from}. Available columns are ${columns.join(', ')}.`,
    why: 'The selected source has no such column.',
    fix: 'Use one of the listed columns in where or change from.',
  },
  CEL_EVAL: {
    status: 400,
    message: ({part, detail}: {part: string; detail: string}) => `the ${part} expression could not be run: ${detail}`,
    why: 'The expression ran against a row it cannot read, or it asked for more than the limits allow.',
    fix: 'Guard the field the expression reads, then call the tool again.',
  },
  STORE: {
    message: ({detail}: {detail: string}) => `the design store could not be read or written: ${detail}`,
    why: 'The SQLite file under the plugin storage directory refused the statement, or held a row the schema refuses.',
    fix: 'Check the plugin storage directory is writable, then call the tool again.',
  },
  IMAGE_UNREADABLE: {
    message: ({file, detail}: {file: string; detail: string}) => `the image ${file} could not be read: ${detail}`,
    why: 'The referenced file is gone or unreadable, or the decoder it needs could not be loaded.',
    fix: 'Capture the page and export the design node again, then call design_check again.',
  },
  IMAGE_FORMAT: {
    message: ({file, format}: {file: string; format: string}) =>
      `the image ${file} is ${format}, which could not be decoded`,
    why: 'The bytes are in a format the decoder refuses, or they are not an image at all.',
    fix: 'Re-export the image as PNG, JPEG, WebP, GIF, BMP, TIFF or HEIF, then call design_check again.',
  },
  RANKING_REFUSED: {
    status: 400,
    message: ({detail}: {detail: string}) => `the component ranking options were refused: ${detail}`,
    why: 'The ranking block in the plugin options holds a key it does not know, or a number outside its bounds.',
    fix: 'Fix the ranking block in the conciv config, then start the dev server again.',
  },
  COMPOSITION_REFUSED: {
    status: 400,
    message: ({slot, detail}: {slot: string; detail: string}) => `the ${slot} composition was refused: ${detail}`,
    why: 'The pairing block in the plugin options names a strategy or a stage the registry does not hold, or composes them a way the slot cannot run.',
    fix: 'Fix the pairing block in the conciv config against the strategies the start-up log lists, then start the dev server again.',
  },
  DEADLINE_PASSED: {
    status: 504,
    message: ({ms}: {ms: number}) => `the stage ran past its deadline of ${ms}ms`,
    why: 'The page or the pairing search did not finish inside the deadline the call carried.',
    fix: 'Read the partial answer, then call again for what it lists as pending.',
  },
})

export type DesignError = (typeof designErrors)['is'] extends ((error: unknown) => error is infer Failure)
  ? Failure
  : never

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    'design-experimental': typeof designErrors
  }
}
