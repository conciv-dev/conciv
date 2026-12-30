import {type ConfigProvider, Effect} from 'effect'
import {opencodeModels} from './opencode/models.js'
import {opencode as opencodeAdapter} from './adapters.js'
import {readOptionalConfig} from './_shared/optional-config.js'
import {type HarnessChatDeps} from '@conciv/types/harness-types'
import {opencodeHistory, storagePath} from './opencode/history.js'
import type {ModelMessage} from '@conciv/types/chat-message-types'
import {imageFileRefs, withImageFileRefs} from './_shared/image-refs.js'
import {defineChatConfig, defineHarness, modelQueries} from './_shared/contract.js'

const opencodeChatConfig = defineChatConfig((deps: HarnessChatDeps) =>
  Effect.sync(() => ({
    adapter: opencodeAdapter(deps.model ?? 'opencode/claude-sonnet-4-5', {}),
    modelOptions: deps.resumeSessionId ? {sessionId: deps.resumeSessionId} : {},
    prepare: (messages: ModelMessage[]) => withImageFileRefs(deps, 'opencode', messages, imageFileRefs),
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
      imageInput: 'fileRef',
      init: 'none',
      login: 'none',
    },
    chatConfig: opencodeChatConfig,
    ...modelQueries({models: opencodeModels(), defaultModel: Effect.succeed('opencode/claude-sonnet-4-5')}),
    history: opencodeHistory(dbPath),
    resume: {command: ({nativeId}) => ({bin: 'opencode', args: ['--session', nativeId]})},
  })
}
