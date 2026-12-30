import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createHash} from 'node:crypto'
import {Effect, FileSystem} from 'effect'
import {claudeCode} from '../adapters.js'
import {claudePluginDir} from './plugin-dir.js'
import {definedEntries} from '../_shared/env.js'
import {defineChatConfig} from '../_shared/contract.js'
import {causeFrom, harnessErrors} from '@conciv/errors'
import {withImageFileRefs} from '../_shared/image-refs.js'
import type {ModelMessage} from '@conciv/types/chat-message-types'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {FILE_REF_PREFIX, type HarnessChatDeps} from '@conciv/types/harness-types'
import {CLAUDE_BIN, declaredMcpServers, mcpConfigFile, type McpServers} from './args.js'

const GIT_RISKS = [
  'push --force*',
  'push * --force*',
  'push -f*',
  'push * -f*',
  'push --delete*',
  'push * --delete*',
  'push -d*',
  'push * -d *',
  'push * :**',
  'reset --hard*',
  'reset * --hard*',
  'clean*',
  'branch -D*',
  'branch * -D*',
  'gc --prune*',
  'gc * --prune*',
]

export const CLAUDE_ASK_RULES = [
  ...GIT_RISKS.flatMap((risk) => [`Bash(git ${risk})`, `Bash(git * ${risk})`]),
  'Bash(rm -r*)',
  'Bash(rm -fr*)',
  'Bash(rm -R*)',
  'Bash(rm -fR*)',
  'Bash(rm * -r*)',
  'Bash(chmod -R*)',
  'Bash(chown -R*)',
  'Bash(sudo *)',
]

const claudeAskSettingsFile = Effect.fn('core.harness.claudeSettings')(function* () {
  const fs = yield* FileSystem.FileSystem
  const settings = JSON.stringify({permissions: {ask: CLAUDE_ASK_RULES}})
  const digest = createHash('sha256').update(settings).digest('hex').slice(0, 16)
  const path = join(tmpdir(), `conciv-claude-settings-${digest}.json`)
  yield* fs
    .writeFileString(path, settings)
    .pipe(Effect.mapError((cause) => harnessErrors.CLAUDE_FILES_FAILED(causeFrom(cause))))
  return path
}, Effect.provide(NodeFileSystem.layer))

const removeFile = Effect.fn('core.harness.claudeMcpRelease')(function* (path: string) {
  const fs = yield* FileSystem.FileSystem
  yield* fs
    .remove(path, {force: true})
    .pipe(Effect.mapError((cause) => harnessErrors.CLAUDE_FILES_FAILED(causeFrom(cause))))
}, Effect.provide(NodeFileSystem.layer))

const claudeMcpConfigFile = Effect.fn('core.harness.claudeMcpConfig')(function* (servers: McpServers) {
  if (Object.keys(servers).length === 0) return null
  const fs = yield* FileSystem.FileSystem
  const file = mcpConfigFile(tmpdir(), servers)
  yield* fs
    .writeFileString(file.path, file.contents, {mode: file.mode})
    .pipe(Effect.mapError((cause) => harnessErrors.CLAUDE_FILES_FAILED(causeFrom(cause))))
  return file.path
}, Effect.provide(NodeFileSystem.layer))

const MCP_TOOL_TIMEOUT_MS = 3_600_000

const BRIDGED_CONCIV_TOOLS = ['mcp__tanstack']

function spaceFreePath(flag: string, path: string): string {
  if (/\s/.test(path)) {
    throw harnessErrors.CLAUDE_PATH_HAS_WHITESPACE({flag, path})
  }
  return path
}

export function claudeExecutable(
  pluginDir: string | null,
  settingsFile: string | null = null,
  configFile: string | null = null,
): string {
  const flags = [CLAUDE_BIN, '--strict-mcp-config']
  if (configFile) flags.push('--mcp-config', spaceFreePath('--mcp-config', configFile))
  if (pluginDir) flags.push('--plugin-dir', spaceFreePath('--plugin-dir', pluginDir))
  if (settingsFile) flags.push('--settings', spaceFreePath('--settings', settingsFile))
  return flags.join(' ')
}

function withLastUserText(messages: ModelMessage[], text: string): ModelMessage[] {
  const lastUserIndex = messages.findLastIndex((message) => message.role === 'user')
  if (lastUserIndex === -1) return messages
  return messages.map((message, index) => (index === lastUserIndex ? {...message, content: text} : message))
}

function claudeImageRefs(paths: string[]): string {
  return `${FILE_REF_PREFIX} ${paths.map((path) => `@${path}`).join(' ')}`
}

export const claudeChatConfig = defineChatConfig(
  Effect.fn('core.harness.claudeChatConfig')(function* (deps: HarnessChatDeps) {
    const prepare = (messages: ModelMessage[]) =>
      deps.kind === 'compact'
        ? Effect.succeed(withLastUserText(messages, '/compact'))
        : withImageFileRefs(deps, 'claude', messages, claudeImageRefs)
    const servers = declaredMcpServers(deps.mcpServers ?? [])
    const [pluginDir, settingsFile, configFile] = yield* Effect.all([
      claudePluginDir(),
      claudeAskSettingsFile(),
      claudeMcpConfigFile(servers),
    ])
    return {
      mcpServers: Object.keys(servers),
      ...(configFile === null ? {} : {release: removeFile(configFile)}),
      adapter: claudeCode(deps.model ?? 'opus', {
        addDirs: [deps.cwd],
        claudeExecutable: claudeExecutable(pluginDir, settingsFile, configFile),
        systemPromptMode: 'append',
        emitDiff: false,
        allowedTools: BRIDGED_CONCIV_TOOLS,
        disallowedTools: ['AskUserQuestion'],
        env: definedEntries({
          MCP_TOOL_TIMEOUT: String(MCP_TOOL_TIMEOUT_MS),
          CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT: '0',
          ENABLE_TOOL_SEARCH: 'false',
          ...deps.env,
          ...(deps.effort ? {CLAUDE_CODE_EFFORT_LEVEL: deps.effort} : {}),
        }),
      }),
      modelOptions: {permissionMode: 'auto', ...(deps.resumeSessionId ? {sessionId: deps.resumeSessionId} : {})},
      prepare,
    }
  }),
)
