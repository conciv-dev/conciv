import {defineErrorCatalog} from 'evlog'

export const pluginHostErrors = /* @__PURE__ */ defineErrorCatalog('plugin-host', {
  CALL_STOPPED: {
    status: 500,
    message: 'The call was stopped',
    why: 'The caller cancelled the plugin operation or the host stopped',
    fix: 'Retry the operation while the plugin is active',
  },
  TOOL_AFTER_FAILED: {
    status: 500,
    message: 'A plugin failed after executing a tool',
    why: 'The after-execution hook rejected its result',
    fix: 'Check the plugin tool hook and its input',
  },
  SETUP_FAILED: {
    status: 500,
    message: ({plugin}: {plugin: string}) => 'Plugin setup failed in ' + plugin,
    why: 'The plugin rejected activation',
    fix: 'Check the plugin options and startup dependencies',
  },
  CLEANUP_FAILED: {
    status: 500,
    message: ({plugin}: {plugin: string}) => 'Plugin cleanup failed in ' + plugin,
    why: 'The plugin rejected its shutdown callback',
    fix: 'Check resources held by the plugin at shutdown',
  },
  SUBSCRIPTION_CLOSE_FAILED: {
    status: 500,
    message: ({plugin}: {plugin: string}) => 'A plugin subscription could not close in ' + plugin,
    why: 'An event iterator rejected its return request',
    fix: 'Check the event source and its shutdown callback',
  },
  JOB_CANCEL_FAILED: {
    status: 500,
    message: ({plugin}: {plugin: string}) => 'Plugin job cancellation failed in ' + plugin,
    why: 'The plugin rejected its cancellation callback',
    fix: 'Check the plugin logs for work still running after cancellation',
  },
  TOOL_PROGRESS_FAILED: {
    status: 500,
    message: ({plugin}: {plugin: string}) => 'Plugin tool progress could not be delivered in ' + plugin,
    why: 'The tool caller rejected an update',
    fix: 'Check whether the caller disconnected or rejected the progress payload',
  },
  JOB_FAILED: {
    status: 500,
    message: ({plugin}: {plugin: string}) => 'A plugin job failed in ' + plugin,
    why: 'The registered job rejected its work request',
    fix: 'Inspect the job input and plugin diagnostics',
  },
  JOB_NOTICE_FAILED: {
    status: 500,
    message: ({plugin}: {plugin: string}) => 'A plugin job could not produce a notice in ' + plugin,
    why: 'The notice callback rejected the completed job',
    fix: 'Inspect the job output and notification formatter',
  },
  SESSION_HOOK_FAILED: {
    status: 500,
    message: ({plugin}: {plugin: string}) => 'A plugin session hook failed in ' + plugin,
    why: 'The session callback rejected its event',
    fix: 'Check the session hook and its input',
  },
  ENTRYPOINT_NOT_FOUND: {
    status: 404,
    message: ({target}: {target: string}) => `Plugin entrypoint not found: ${target}`,
    why: 'The package has no server or ./plugin-experimental export.',
    fix: 'Check the plugin name in the config, and that the package exports a plugin entry.',
  },
  TARGET_UNREADABLE: {
    status: 404,
    message: ({target}: {target: string}) => `The plugin target ${target} can't be read`,
    why: 'Its path was missing or unreadable while the plugin loaded.',
    fix: 'Check the plugin path in the config, and that the build that writes it finished.',
  },
  TARGET_READ_FAILED: {
    status: 500,
    message: ({target}: {target: string}) => `Reading the plugin target ${target} failed`,
    why: 'The filesystem refused the read: a permission, a device or an I/O error, not a missing path.',
    fix: 'Check the permissions and the device of the plugin path, then load it again.',
  },
  ENTRYPOINT_UNLOADABLE: {
    status: 500,
    message: ({entry}: {entry: string}) => `The plugin entry ${entry} can't be imported`,
    why: 'Importing it threw: its code failed to parse or run, or something it imports is missing.',
    fix: 'Rebuild the plugin and fix the error its import threw, then load it again.',
  },
  EXPERIMENTAL_UNREADABLE: {
    message: ({entry}: {entry: string}) => `The ./plugin-experimental file ${entry} can't be read`,
  },
  EXPERIMENTAL_OPTIONS_NOT_JSON: {
    status: 400,
    message: 'Plugin options must be JSON to reach its ./plugin-experimental',
    fix: 'Give the plugin options made of plain JSON values only.',
  },
  CHUNK_MANIFEST_INVALID: {
    message: ({entry, problem}: {entry: string; problem: string}) => `The chunk manifest of ${entry} ${problem}`,
    fix: 'Rebuild the plugin so its chunk manifest matches its files.',
  },
  DEFINITION_INVALID: {
    message: 'Plugin must export a default definition with an id and an effect or setup function.',
    fix: 'Export default Plugin.define({id, setup}) from the plugin entry.',
  },
  DUPLICATE_ID: {
    status: 409,
    message: ({id}: {id: string}) => `Duplicate plugin ID: ${id}`,
    fix: 'Give each plugin its own id, or list it once.',
  },
  DUPLICATE_INSTANCE_IDS: {
    status: 409,
    message: ({ids}: {ids: string}) => `duplicate instance plugin ids: ${ids}`,
    fix: 'Give each plugin its own id, or list it once.',
  },
  REMOVE_NEEDS_TARGET: {
    status: 400,
    message: 'Plugin remove operation requires a target',
    fix: 'Write the plugin name after the minus sign, as "-name".',
  },
  MODULE_FILE_MISSING: {
    status: 404,
    message: ({resolved}: {resolved: string}) => `Cannot find module file ${resolved}`,
    fix: 'Check the import path, and that the file exists with one of the extensions conciv resolves.',
  },
  RPC_ERROR_RETURNED: {
    message: ({type}: {type: string}) => `RPC error ${type}`,
  },
  BUNDLER_HOOK_FAILED: {
    status: 500,
    message: ({hook, plugin, module, reason}: {hook: string; plugin: string; module: string; reason: string}) =>
      `conciv: the ${hook} hook of plugin ${plugin} failed on ${module}: ${reason}`,
    why: "The plugin's bundler part threw or failed while the dev server ran it.",
    fix: "Fix the plugin's bundler hook, or remove the plugin, and reload the page.",
  },
  MCP_SERVER_NAME_INVALID: {
    status: 400,
    message: ({plugin}: {plugin: string}) =>
      `conciv: the plugin ${plugin} named an MCP server with something that is not a usable name`,
    why: "A server's name must be a string of letters, digits, `_`, `-`, `:` or `.`, at most 128 of them: it keys the agent CLI's saved authorization, names the server in a log line, and is typed back into that CLI by hand.",
    fix: 'Name the server with those characters. The name is not reported, because anything may have been passed in its place.',
  },
  MCP_SERVER_INVALID: {
    status: 400,
    message: ({plugin, server}: {plugin: string; server: string}) =>
      `conciv: the plugin ${plugin} declared the MCP server "${server}" with a configuration conciv cannot read`,
    why: 'ctx.mcp.set takes a local server ({type: "local", command}) or a remote one ({type: "remote", url}), with the optional fields of that kind only.',
    fix: "Declare the server with the fields of its kind. The configuration itself is not reported, because a server's headers can carry a token.",
  },
  MCP_SERVER_RESERVED: {
    status: 409,
    message: ({plugin, server}: {plugin: string; server: string}) =>
      `conciv: the plugin ${plugin} tried to declare the MCP server "${server}", which is conciv's own`,
    why: 'The engine gives every agent its own conciv server under that name, so a plugin cannot redefine or remove it.',
    fix: 'Declare the server under another name.',
  },
  MCP_SERVER_DUPLICATE: {
    status: 409,
    message: ({plugin, server}: {plugin: string; server: string}) =>
      `conciv: the plugin ${plugin} declared the MCP server "${server}", which another plugin had already declared`,
    why: 'Two declarations of one name would leave which server an agent gets to the order the plugins happen to run in.',
    fix: 'Guard the declaration with ctx.mcp.transform((editor) => { if (editor.get(name)) return; editor.set(name, config) }) to leave an existing server alone, or declare it under another name.',
  },
  BUNDLER_HOOKS_INVALID: {
    status: 400,
    message: ({plugin}: {plugin: string}) =>
      `conciv: the plugin ${plugin} registered a bundler hook that is not a function`,
    why: 'ctx.bundler.add takes transform, resolveId and load, each a function when set.',
    fix: 'Pass functions for the hooks the plugin sets, and leave the others out.',
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    'plugin-host': typeof pluginHostErrors
  }
}
