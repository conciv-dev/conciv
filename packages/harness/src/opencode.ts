import {Effect, type ConfigProvider} from 'effect'
import {readOptionalConfig} from './_shared/optional-config.js'
import {opencode as opencodeAdapter} from './adapters.js'
import {type HarnessChatDeps} from '@conciv/types/harness-types'
import {defineHarness, modelQueries, defineChatConfig} from './_shared/contract.js'
import {opencodeHistory, storagePath} from './opencode/history.js'
import {opencodeModels} from './opencode/models.js'

const opencodeChatConfig = defineChatConfig((deps: HarnessChatDeps) =>
  Effect.sync(() => ({
    adapter: opencodeAdapter(deps.model ?? 'opencode/claude-sonnet-4-5', {}),
    modelOptions: deps.resumeSessionId ? {sessionId: deps.resumeSessionId} : {},
  })),
)

export function opencode(provider: ConfigProvider.ConfigProvider) {
  const dbPath = storagePath(readOptionalConfig(provider, 'XDG_DATA_HOME'))
  return defineHarness({
    id: 'opencode',
    binName: 'opencode',
    displayName: 'OpenCode',
    capabilities: {
      resume: true,
      permissionGate: 'none',
      transcriptHistory: true,
      compaction: false,
      systemPrompt: 'flag',
      mcp: 'http',
      slashCommands: 'none',
      imageInput: false,
      init: 'none',
      login: 'none',
    },
    chatConfig: opencodeChatConfig,
    ...modelQueries({models: opencodeModels(), defaultModel: Effect.succeed('opencode/claude-sonnet-4-5')}),
    history: opencodeHistory(dbPath),
    resume: {command: ({nativeId}) => ({bin: 'opencode', args: ['--session', nativeId]})},
  })
}
