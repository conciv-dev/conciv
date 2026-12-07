import {describe, expect, it} from 'vitest'
import {chat, type StreamChunk} from '@tanstack/ai'
import {defineSandbox, withSandbox} from '@tanstack/ai-sandbox'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {SessionId} from '@conciv/types/chat-types'
import type {HarnessPermissionAsk} from '@conciv/types/harness-types'
import {geminiCli} from '../../src/gemini-cli/gemini-cli.js'
import {fakeGeminiSandbox} from '../utils/fake-gemini.js'

describe("an ACP agent's permission ask", () => {
  it('reaches conciv with the tool call it asks for, waits for the answer, and the tool runs once allowed', async () => {
    const asked: HarnessPermissionAsk[] = []
    const config = await geminiCli.chatConfig({
      cwd: tempDir('gemini-acp-'),
      sessionId: SessionId.parse('ses_gemini_acp'),
      askPermission: async (ask) => {
        asked.push(ask)
        return {allowed: true}
      },
      resumeSessionId: null,
      env: {},
      kind: 'chat',
    })

    const chunks: StreamChunk[] = []
    for await (const chunk of chat({
      adapter: config.adapter,
      messages: [{role: 'user', content: 'Remove the scratch folder'}],
      threadId: 'gemini-acp-thread',
      runId: 'gemini-acp-run',
      modelOptions: config.modelOptions,
      middleware: [withSandbox(defineSandbox({id: 'gemini-acp', provider: fakeGeminiSandbox()}))],
    }))
      chunks.push(chunk)

    expect(asked).toEqual([
      {
        action: 'execute',
        resources: ['rm -r /tmp/conciv-ask-check'],
        metadata: {command: 'rm -r /tmp/conciv-ask-check'},
        toolCallId: 'call_rm_1',
      },
    ])
    expect(chunks.flatMap((chunk) => (chunk.type === 'TEXT_MESSAGE_CONTENT' ? [chunk.delta] : [])).join('')).toBe(
      'removed it',
    )
  })
})
