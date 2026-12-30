import {defineErrorCatalog} from 'evlog'

export const harnessErrors = /* @__PURE__ */ defineErrorCatalog('harness', {
  CHAT_CONFIG_FAILED: {
    status: 500,
    message: ({harness}: {harness: string}) => `The ${harness} harness could not configure the chat adapter`,
    why: 'The harness rejected the configuration for this turn',
    fix: 'Check the selected model and harness installation',
  },
  MESSAGE_PREPARATION_FAILED: {
    status: 500,
    message: 'The harness could not prepare the provider messages',
    why: 'The harness failed to transform the conversation for the model',
    fix: 'Check the attachments and input formats supported by the model',
  },
  HISTORY_DATABASE_FAILED: {
    status: 500,
    message: ({path}: {path: string}) => `the harness could not read the session database at ${path}`,
    why: 'The CLI database could not be opened read-only or its history query failed',
    fix: 'Check database permissions and the installed CLI schema',
  },
  CONFIG_READ_FAILED: {
    status: 500,
    message: ({path}: {path: string}) => `The harness could not read ${path}`,
    why: 'A configuration or cache file was unreadable or contained invalid data',
    fix: 'Check that the file is readable by the user running the engine',
  },
  CODEX_CONFIG_INVALID: {
    status: 500,
    message: 'The Codex configuration could not be parsed',
    why: 'The Codex config.toml file contains invalid TOML',
    fix: 'Correct the TOML syntax in config.toml or remove the invalid model settings',
  },
  CLAUDE_PROBE_FAILED: {
    status: 500,
    message: 'the Claude Agent SDK could not initialize a session probe',
    why: 'The SDK failed to load, initialize, or close the CLI session',
    fix: 'Check the Claude installation and sign in again',
  },
  CLAUDE_FILES_FAILED: {
    status: 500,
    message: 'the engine could not prepare the Claude input files',
    why: 'The settings file or attached images could not be written',
    fix: 'Check temporary storage and project directory permissions',
  },
  IMAGE_FILES_FAILED: {
    status: 500,
    message: ({harness}: {harness: string}) => `the engine could not write the images attached for ${harness}`,
    why: 'The attached images could not be written to the project tmp directory',
    fix: 'Check the project directory permissions and the free space on the disk',
  },
  CLAUDE_PATH_HAS_WHITESPACE: {
    message: ({flag, path}: {flag: string; path: string}) =>
      `claudeExecutable: ${flag} path "${path}" contains whitespace. The claude harness cannot pass a path containing whitespace because @tanstack/ai-claude-code splits its executable string on plain spaces before spawning. Move it to a space-free path.`,
    fix: 'Move the project or the conciv state folder to a path with no spaces.',
  },
  CLAUDE_NOT_INSTALLED: {
    message: 'Claude Code is not installed. Install it, then run `claude auth login`.',
    fix: 'Install Claude Code, then run `claude auth login`.',
  },
  CLAUDE_NO_MODELS: {message: 'the Agent SDK listed no Claude models'},
  CLI_ACCESS_FAILED: {
    status: 500,
    message: ({bin}: {bin: string}) => `the harness could not execute ${bin}`,
    why: 'The executable is absent or the current user lacks execute permission',
    fix: 'Check the configured PATH and executable permissions',
  },
  CLI_STOP_FAILED: {
    status: 500,
    message: 'the harness could not stop its CLI process group',
    why: 'The operating system rejected the shutdown request',
    fix: 'Check permissions and stop any orphaned CLI processes',
  },
  MODEL_LIST_TOO_LARGE: {
    status: 500,
    message: ({limit}: {limit: number}) => `opencode models printed more than ${limit} bytes`,
    why: 'The CLI exceeded the model listing output limit',
    fix: 'Check the configured providers and the output of opencode models --verbose',
  },
  OPENCODE_MODELS_FAILED: {
    message: ({exit, stderr}: {exit: string; stderr: string}) => `opencode models failed (${exit}): ${stderr}`,
    fix: 'Run `opencode models --verbose` in a terminal to see what goes wrong.',
  },
  FILE_SHRANK: {message: ({path}: {path: string}) => `${path} shrank while it was read`},
  MODELS_NOT_LISTED: {
    message: ({harness}: {harness: string}) => `the models of ${harness} could not be listed`,
    fix: "Run the CLI's model list in a terminal to see what goes wrong.",
  },
  DEFAULT_MODEL_NOT_READ: {
    message: ({harness}: {harness: string}) => `the default model of ${harness} could not be read`,
  },
  LOGIN_NOT_CHECKED: {
    message: ({harness}: {harness: string}) => `the login of ${harness} could not be checked`,
  },
  NO_STRUCTURED_OUTPUT: {
    message: ({name}: {name: string}) => `harness '${name}' does not support structured output`,
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    harness: typeof harnessErrors
  }
}
