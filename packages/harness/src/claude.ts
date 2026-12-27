import {homedir} from 'node:os'
import type {ConfigProvider} from 'effect'
import {readOptionalConfig} from './_shared/optional-config.js'
import {claudeInit} from './init/claude.js'
import {claudeConfigDir} from './init/claude/state.js'
import {defineHarness, modelQueries, commandList, loginProbe} from './_shared/contract.js'
import {claudeSessionArgs, claudeConnectCommand} from './claude/args.js'
import {claudeChatConfig} from './claude/chat.js'
import {claudeHistory} from './claude/history.js'
import {claudeQueries, type ClaudeProbeEnv} from './claude/sdk.js'
import {definedEntries} from './_shared/env.js'
import type {HarnessConnectContext} from '@conciv/types/harness-types'
import type {TtyCommand} from '@conciv/types/terminal-types'

const NESTED_SESSION_MARKERS = ['CLAUDECODE', 'CLAUDE_CODE_', 'CLAUDE_EFFORT', 'AI_AGENT']

export function claudeTtyCommand(ctx: HarnessConnectContext): TtyCommand {
  const {args, files} = claudeConnectCommand(ctx)
  return {
    bin: 'claude',
    args,
    env: {TERM: 'xterm-256color', COLORTERM: 'truecolor'},
    unsetEnvPrefixes: NESTED_SESSION_MARKERS,
    ...(files.length > 0 ? {files} : {}),
  }
}

const PROBE_ENV_NAMES = ['PATH', 'CLAUDE_CONFIG_DIR', 'ANTHROPIC_API_KEY']

function readProbeEnv(provider: ConfigProvider.ConfigProvider): ClaudeProbeEnv {
  const configured = Object.fromEntries(PROBE_ENV_NAMES.map((name) => [name, readOptionalConfig(provider, name)]))
  return {...process.env, ...definedEntries(configured)}
}

export function claude(provider: ConfigProvider.ConfigProvider) {
  const configDir = claudeConfigDir({home: homedir(), override: readOptionalConfig(provider, 'CLAUDE_CONFIG_DIR')})
  const queries = claudeQueries(configDir, () => readProbeEnv(provider))
  return defineHarness({
    id: 'claude',
    binName: 'claude',
    displayName: 'Claude',
    ...modelQueries(queries),
    capabilities: {
      resume: true,
      permissionGate: 'callback',
      transcriptHistory: true,
      compaction: true,
      systemPrompt: 'file',
      mcp: 'http',
      slashCommands: 'live',
      imageInput: 'fileRef',
      init: 'files',
      login: 'probe',
    },
    init: claudeInit,
    chatConfig: claudeChatConfig,
    commands: commandList(queries.commands),
    login: loginProbe(queries.login),
    history: claudeHistory(configDir),
    tty: {command: claudeTtyCommand},
    resume: {command: ({nativeId}) => ({bin: 'claude', args: claudeSessionArgs(nativeId, true)})},
  })
}
