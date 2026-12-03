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
  ACT_MALFORMED: {
    status: 400,
    message: ({explanation}: {explanation: string}) => explanation,
    why: 'agent_act takes { "steps": [{ "ref": "…", "action": "…", "args": […] }] }, and this call has another shape.',
    fix: 'Send the call again in the shape the message names, every step in one call.',
  },
  ACT_CALLBACK_THREW: {
    status: 500,
    message: ({action, ref, error}: {action: string; ref: string; error: string}) =>
      `${action} on ${ref} didn't happen: the app's change callback threw "${error}".`,
    why: "The page's own code that runs when this component changes threw an error, so the app kept the value it had.",
    fix: 'Tell the person what the app said, then try another value or another way, or leave this step to them.',
  },
  ACT_OUTSIDE_CALL: {
    status: 409,
    message: ({action, ref}: {action: string; ref: string}) =>
      `${action} on ${ref} ran outside an agent call, so it didn't run.`,
    why: 'A widget step runs only inside the agent call that asked for it, so the engine can ask the person about it.',
    fix: 'Run the step again through agent_act.',
  },
  ACT_ENGINE_SILENT: {
    status: 503,
    message: ({action, ref}: {action: string; ref: string}) =>
      `The engine didn't answer about ${action} on ${ref}, so it didn't run.`,
    why: 'Before a widget step runs, the widget asks the engine whether it may, and that question got no answer.',
    fix: 'Check that the engine is running and the widget is connected, then run the step again.',
  },
  HISTORY_SEEK_NOT_OWN: {
    status: 403,
    message: ({to, low, high}: {to: number; low: number; high: number}) =>
      `seek to ${to} would move over changes another session's agent made, so nothing moved. This session can seek from ${low} to ${high}.`,
    why: "A session's history calls act only on the changes its own agent calls made and the changes the person or the app made.",
    fix: 'Seek to a position between the two the message names, or ask the person to undo the other changes.',
  },
  HISTORY_UNDO_NOT_OWN: {
    status: 403,
    message: ({source, count}: {source: string; count: number}) =>
      `undoSource "${source}" would undo ${count === 1 ? 'a change' : `${count} changes`} another session's agent made, so nothing was undone.`,
    why: "A session's history calls act only on the changes its own agent calls made and the changes the person or the app made.",
    fix: 'Seek back over only the changes this session made, or ask the person to undo the others.',
  },
  HISTORY_CLEAR_NOT_OWN: {
    status: 403,
    message: ({count}: {count: number}) =>
      `clear would drop ${count === 1 ? 'a change' : `${count} changes`} another session's agent made, so nothing was cleared.`,
    why: "A session's history calls act only on the changes its own agent calls made and the changes the person or the app made.",
    fix: 'Leave the history as it is, or ask the person to clear it.',
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    tool: typeof toolErrors
  }
}
