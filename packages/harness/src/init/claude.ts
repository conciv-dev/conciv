import {Config, ConfigProvider, Effect, Option} from 'effect'
import type {HarnessInit, HarnessInitCard, HarnessInitCommand, HarnessInitPlan} from '@conciv/types/harness-types'
import {claudeConfigDir, claudeConnectServesProject} from './claude/state.js'
import {CONCIV_MCP_SERVER} from './claude/names.js'
import {claudeConnectDir, claudeConnectPluginFiles, CLAUDE_CONNECT_INSTALL_TARGET} from './claude/files.js'

const ClaudeConfigDirConfig = Config.option(Config.String('CLAUDE_CONFIG_DIR')).pipe(Config.map(Option.getOrUndefined))

function readClaudeConfigDir(provider: ConfigProvider.ConfigProvider | undefined): string | undefined {
  return Effect.runSync(ClaudeConfigDirConfig.parse(provider ?? ConfigProvider.fromEnv({preserveEmptyStrings: true})))
}

const INSTALL_ARGS = ['plugin', 'install', CLAUDE_CONNECT_INSTALL_TARGET, '--scope', 'local']
const UPDATE_ARGS = ['plugin', 'update', CLAUDE_CONNECT_INSTALL_TARGET, '--scope', 'local']

function shellQuoted(value: string): string {
  return `'${value.split("'").join(`'\\''`)}'`
}

function installCommands(root: string): HarnessInitCommand[] {
  return [
    {bin: 'claude', args: ['plugin', 'marketplace', 'add', root]},
    {bin: 'claude', args: INSTALL_ARGS},
    {bin: 'claude', args: UPDATE_ARGS},
  ]
}

function installPlan(stateDir: string): HarnessInitPlan {
  const root = claudeConnectDir(stateDir)
  return {root, files: claudeConnectPluginFiles({stateDir}), commands: installCommands(root)}
}

function installCard(root: string): HarnessInitCard {
  return {
    title: 'Install the conciv claude plugin',
    body: 'Register the generated conciv marketplace and install the connect plugin with the claude CLI. Full steps: https://conciv.dev/docs/agents',
    snippet: [
      `claude plugin marketplace add ${shellQuoted(root)}`,
      `claude ${INSTALL_ARGS.join(' ')}`,
      `claude ${UPDATE_ARGS.join(' ')}`,
    ].join('\n'),
  }
}

export const claudeInit: HarnessInit<'claude'> = {
  harnessId: 'claude',
  detection: {bin: 'claude', configDir: ['.claude']},
  hub: {
    name: 'Claude',
    shellEnv: 'CLAUDECODE',
    sessionEnv: 'CLAUDE_CODE_SESSION_ID',
    add: (command, env) => [
      'claude',
      'mcp',
      'add',
      '-s',
      'user',
      CONCIV_MCP_SERVER,
      ...Object.entries(env).flatMap(([name, value]) => ['-e', `${name}=${value}`]),
      '--',
      ...command,
    ],
    remove: ['claude', 'mcp', 'remove', '-s', 'user', CONCIV_MCP_SERVER],
  },
  init: 'files',
  title: 'Install the conciv claude plugin',
  running: 'Installing the conciv claude plugin…',
  completed: 'Installed the conciv claude plugin',
  planSummary: `install ${CLAUDE_CONNECT_INSTALL_TARGET} through the claude plugin manager`,
  plan: (project) => installPlan(project.stateDir),
  installed: (project) =>
    claudeConnectServesProject({
      configDir: claudeConfigDir({home: project.home, override: readClaudeConfigDir(project.configProvider)}),
      stateDir: project.stateDir,
      root: project.cwd,
      files: claudeConnectPluginFiles({stateDir: project.stateDir}),
    }),
  manualCard: installCard,
}
