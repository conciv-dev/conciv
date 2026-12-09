import {describe, expect, test} from 'vitest'
import {z} from 'zod'
import {defineTool} from '@conciv/types/chat-tool-types'
import {askingToolProvisioner} from '../../src/ai.js'
import {linesRuntime} from '../utils/runtime.js'

describe('a tool Claude Code calls through the bridge', () => {
  test("sees the tool use id Claude Code names in _meta as the call id in its context, and null when none is named; Claude Code's permission prompt names the tool use it asks for", async () => {
    const ReplySchema = z.object({result: z.object({content: z.tuple([z.object({text: z.string()})])})})
    const asked: unknown[] = []
    const tool = defineTool({name: 'whoami', description: 'Say which call this is', inputSchema: z.object({})}).server(
      async (_input, context) => ({
        called:
          z.looseObject({harnessToolCallId: z.string()}).safeParse(context?.context).data?.harnessToolCallId ?? null,
      }),
    )
    const server = await askingToolProvisioner(
      async (_threadId, ask) => {
        asked.push(ask)
        return {allowed: true}
      },
      undefined,
      linesRuntime(),
    ).provision([tool], {
      threadId: 'bridge-thread',
      provider: 'local-process',
      permission: {toolName: 'approval_prompt', resolve: () => ({behavior: 'deny'})},
    })
    const call = async (name: string, args: Record<string, unknown>, meta?: Record<string, string>) => {
      const response = await fetch(server.url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${server.token}`,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: {name, arguments: args, ...(meta === undefined ? {} : {_meta: meta})},
        }),
      })
      return JSON.parse(ReplySchema.parse(await response.json()).result.content[0].text)
    }
    try {
      expect(await call('whoami', {}, {'claudecode/toolUseId': 'toolu_1'})).toEqual({called: 'toolu_1'})
      expect(await call('whoami', {})).toEqual({called: null})
      expect(
        await call('approval_prompt', {tool_name: 'Bash', input: {command: 'rm -r /tmp/x'}, tool_use_id: 'toolu_2'}),
      ).toEqual(expect.objectContaining({behavior: 'allow'}))
      expect(asked).toEqual([
        {action: 'bash', resources: ['rm -r /tmp/x'], metadata: {command: 'rm -r /tmp/x'}, toolCallId: 'toolu_2'},
      ])
    } finally {
      await server.close()
    }
  })
})
