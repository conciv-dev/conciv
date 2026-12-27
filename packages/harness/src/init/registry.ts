import {z} from 'zod'
import type {HarnessInitContribution, InitHarnessId} from '@conciv/types/harness-types'
import {claudeInit} from './claude.js'
import {CONCIV_MCP_SERVER} from './claude/names.js'

const OpencodeMetaSchema = z.object({'ai.opencode/sessionID': z.string()})

const CodexMetaSchema = z.object({'x-codex-turn-metadata': z.object({session_id: z.string()})})

const piInit: HarnessInitContribution<'pi'> = {
  harnessId: 'pi',
  detection: {bin: 'pi', configDir: ['.pi']},
  init: 'none',
}

const opencodeInit: HarnessInitContribution<'opencode'> = {
  harnessId: 'opencode',
  detection: {bin: 'opencode', configDir: ['.config', 'opencode']},
  hub: {
    name: 'OpenCode',
    shellEnv: 'OPENCODE',
    sessionEnv: 'OPENCODE_SESSION_ID',
    sessionMeta: (meta) => OpencodeMetaSchema.safeParse(meta).data?.['ai.opencode/sessionID'],
    add: (command, env) => [
      'opencode',
      'mcp',
      'add',
      CONCIV_MCP_SERVER,
      ...Object.entries(env).map(([name, value]) => `--env=${name}=${value}`),
      '--',
      ...command,
    ],
  },
  init: 'none',
}

const geminiCliInit: HarnessInitContribution<'gemini-cli'> = {
  harnessId: 'gemini-cli',
  detection: {bin: 'gemini', configDir: ['.gemini']},
  hub: {
    name: 'Gemini CLI',
    shellEnv: 'GEMINI_CLI',
    add: (command, env) => [
      'gemini',
      'mcp',
      'add',
      '-s',
      'user',
      ...Object.entries(env).map(([name, value]) => `--env=${name}=${value}`),
      CONCIV_MCP_SERVER,
      ...command,
    ],
    remove: ['gemini', 'mcp', 'remove', '-s', 'user', CONCIV_MCP_SERVER],
  },
  init: 'none',
}

const codexInit: HarnessInitContribution<'codex'> = {
  harnessId: 'codex',
  detection: {bin: 'codex', configDir: ['.codex']},
  hub: {
    name: 'Codex',
    shellEnv: 'CODEX_THREAD_ID',
    sessionEnv: 'CODEX_THREAD_ID',
    sessionMeta: (meta) => CodexMetaSchema.safeParse(meta).data?.['x-codex-turn-metadata'].session_id,
    add: (command, env) => [
      'codex',
      'mcp',
      'add',
      CONCIV_MCP_SERVER,
      ...Object.entries(env).flatMap(([name, value]) => ['--env', `${name}=${value}`]),
      '--',
      ...command,
    ],
    remove: ['codex', 'mcp', 'remove', CONCIV_MCP_SERVER],
  },
  init: 'none',
}

export const initContributions: {[Id in InitHarnessId]: HarnessInitContribution<Id>} = {
  claude: claudeInit,
  codex: codexInit,
  'gemini-cli': geminiCliInit,
  opencode: opencodeInit,
  pi: piInit,
}
