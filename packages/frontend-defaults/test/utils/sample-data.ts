import type {FakeHarness, FakeSession} from '@internal/test-utils'
import type {SessionHit} from '@conciv/protocol'
import type {ChatMessage} from '@conciv/types/chat-message-types'
import {SessionId, type ChatCommand, type HarnessModelInfo} from '@conciv/types/chat-types'

const EFFORTS: NonNullable<HarnessModelInfo['efforts']> = ['low', 'medium', 'high', 'xhigh', 'max']

const ENGINE_MODELS: readonly HarnessModelInfo[] = [
  {id: 'opus', name: 'Opus 5.5', group: 'Claude', efforts: EFFORTS},
  {id: 'sonnet', name: 'Sonnet 5.5', group: 'Claude', efforts: EFFORTS},
  {id: 'claude-opus-4-7', name: 'Opus 4.7', group: 'Older versions', efforts: EFFORTS},
  {id: 'claude-haiku-4-5', name: 'Haiku 4.5', group: 'Older versions'},
]

const ENGINE_COMMANDS: readonly ChatCommand[] = [
  {name: 'model', description: 'Set the AI model', source: 'harness'},
  {name: 'deploy', description: 'Ship the branch', source: 'harness'},
]

export function harness(
  id: string,
  name: string,
  models: readonly HarnessModelInfo[],
  commands: readonly ChatCommand[] = [],
): FakeHarness {
  return {
    models: [...models],
    defaultModel: models[0]?.id ?? null,
    modelsFailed: false,
    harness: {id, name, imageInput: false, persistentPty: false},
    login: {loggedIn: true},
    commands,
  }
}

export const ENGINE_HARNESS = harness('fake', 'engine', ENGINE_MODELS, ENGINE_COMMANDS)

export function textMessage(id: string, role: 'user' | 'assistant', content: string): ChatMessage {
  return {id, role, parts: [{type: 'text', content}]}
}

export function seededSession(exchanges: readonly number[]): FakeSession {
  return {
    id: 'ses_seeded',
    title: 'Seeded thread',
    messages: exchanges.flatMap((index) => [
      textMessage(`seeded-question-${index}`, 'user', `seeded exchange ${index}`),
      textMessage(`seeded-answer-${index}`, 'assistant', `seeded answer ${index}`),
    ]),
  }
}

function tallNotes(index: number): string {
  return Array.from({length: 40}, (_, line) => `note ${line + 1} for exchange ${index}`).join('\n')
}

function tallAnswer(index: number): string {
  const findings = Array.from({length: 20}, (_, item) => `- finding ${item + 1} of exchange ${index}`).join('\n')
  const code = Array.from({length: 30}, (_, line) => `const step${line + 1} = ${line + 1}`).join('\n')
  return `## Exchange ${index} findings\n\n${findings}\n\n\`\`\`ts\n${code}\n\`\`\`\n\nclosing line of exchange ${index}`
}

function codeRunParts(index: number): ChatMessage['parts'] {
  return [
    {
      type: 'tool-call',
      id: `seeded-run-${index}`,
      name: 'execute_typescript',
      arguments: JSON.stringify({typescriptCode: `return 'checked the requests of exchange ${index}'`}),
      input: {typescriptCode: `return 'checked the requests of exchange ${index}'`},
      state: 'complete',
    },
    {
      type: 'tool-result',
      toolCallId: `seeded-run-${index}`,
      content: JSON.stringify({success: true, result: 'checked', logs: []}),
      state: 'complete',
    },
  ]
}

export function seededSessionWithCalls(exchanges: readonly number[], tall?: number, codeRun?: number): FakeSession {
  return {
    id: 'ses_seeded',
    title: 'Seeded thread',
    messages: exchanges.flatMap((index): ChatMessage[] => [
      textMessage(`seeded-question-${index}`, 'user', `seeded exchange ${index}`),
      {
        id: `seeded-answer-${index}`,
        role: 'assistant',
        parts: [
          {
            type: 'tool-call',
            id: `seeded-call-${index}`,
            name: 'read_notes',
            arguments: '{}',
            input: {},
            state: 'complete',
            output: index === tall ? tallNotes(index) : `notes for exchange ${index}`,
          },
          ...(index === codeRun ? codeRunParts(index) : []),
          {type: 'text', content: index === tall ? tallAnswer(index) : `seeded answer ${index}`},
        ],
      },
    ]),
  }
}

export function mentionAgent(name: string, mode: 'subagent' | 'primary', description: string) {
  return {
    id: name,
    name,
    description,
    mode,
    hidden: false,
    permissions: [],
    request: {settings: {}, headers: {}, body: {}},
  }
}

export function elsewhereSession(): SessionHit {
  return {
    id: SessionId.parse('ses_billing'),
    title: 'Fix the billing page',
    updatedAt: 1_000,
    running: false,
    origin: 'conciv',
    usage: null,
    model: null,
    effort: null,
    hidden: false,
    native: null,
    harnessKind: 'fake',
    lastRunAt: null,
    excerpt: 'the billing totals are wrong',
    matched: [],
    cwd: '/elsewhere/billing-app',
    resume: null,
    preview: null,
  }
}

export const PANE_SESSION = 'ses_pane'

export const SESSION_ADDRESS = `/panel/${PANE_SESSION}?open=true`

export const MODEL: readonly HarnessModelInfo[] = [{id: 'fake-model', name: 'Fake model'}]
