import {defineErrorCatalog} from 'evlog'

export const toolErrors = /* @__PURE__ */ defineErrorCatalog('tool', {
  NAME_INVALID: {
    status: 400,
    message: ({name}: {name: string}) => `Invalid tool name: ${name}`,
    fix: 'Use only letters, digits and underscores in a tool name.',
  },
  NAME_RESERVED: {
    status: 400,
    message: 'Tool name "execute" is reserved for CodeMode',
    fix: 'Pick another name for the tool.',
  },
  INPUT_NOT_SCHEMA: {
    status: 400,
    message: ({id}: {id: string}) => `Invalid tool definition ${id}: input must be a schema`,
    fix: 'Give the tool input a zod, Effect or JSON schema.',
  },
  DEFINITION_INVALID: {
    status: 400,
    message: ({id, reason}: {id: string; reason: string}) => `Invalid tool definition ${id}: ${reason}`,
  },
  NAMESPACE_INVALID: {
    status: 400,
    message: ({name}: {name: string}) => `Invalid tool namespace: ${name}`,
    fix: 'Use dot-separated segments of letters, digits and underscores.',
  },
  SCHEMA_NOT_CONVERTIBLE: {
    message: ({vendor}: {vendor: string}) => `Schema vendor "${vendor}" does not support JSON Schema conversion`,
    fix: 'Use a zod, Effect or JSON schema for the tool.',
  },
  TOOL_NAME_INVALID: {
    status: 400,
    message: ({name, rule}: {name: string; rule: string}) =>
      `tool "${name}": a tool name is a lowercase snake_case identifier matching ${rule}, so the code-mode isolate can bind it as a JavaScript function name; write page_click, never a dotted name`,
    fix: 'Rename the tool to lowercase snake_case, as page_click.',
  },
  STATE_IGNORE_UNWRITABLE: {
    message: ({file}: {file: string}) => `conciv: could not write ${file}`,
    fix: 'Check that the project folder is writable.',
  },
  BUNDLER_UNAVAILABLE: {
    status: 503,
    message: 'no dev server is attached to conciv',
    why: 'The engine runs without a bundler bridge, so the server tools have nothing to ask.',
    fix: 'Start the engine through the dev server, with the conciv bundler plugin.',
  },
  BUNDLER_FAILED: {
    status: 502,
    message: ({action}: {action: string}) => action,
    why: 'The dev server failed while it answered.',
    fix: "Read the dev server's output for its error.",
  },
  WIDGET_MISSING: {
    status: 409,
    message: 'No conciv widget shows this session. Open the widget on this session, then call again.',
    why: "The agent tools act on the widget showing the caller's session, and no browser tab shows it.",
    fix: 'Open the conciv widget on this session, then call the tool again.',
  },
  WIDGET_LEFT: {
    status: 410,
    message: 'The conciv widget showing this session closed before it answered.',
    why: 'The browser tab that took the call closed or navigated away before it sent its answer.',
    fix: 'Open the conciv widget on this session again, then repeat the call.',
  },
  WIDGET_SILENT: {
    status: 504,
    message: 'The conciv widget showing this session did not answer.',
    why: 'The widget took the call but sent no answer in time, and no permission ask was pending.',
    fix: 'Check that the widget tab is open and responsive, then repeat the call.',
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    tool: typeof toolErrors
  }
}
