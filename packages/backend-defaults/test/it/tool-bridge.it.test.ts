import {describe, expect, test} from 'vitest'
import {z} from 'zod'
import {defineTool} from '@conciv/types/chat-tool-types'
import {askingToolProvisioner} from '../../src/ai.js'

describe('a tool Claude Code calls through the bridge', () => {
  const ReplySchema = z.object({result: z.object({content: z.tuple([z.object({text: z.string()})])})})

  test.for([
    {sent: 'the tool use id Claude Code names in _meta', meta: {'claudecode/toolUseId': 'toolu_1'}, seen: 'toolu_1'},
    {sent: 'no tool use id', meta: undefined, seen: null},
  ])('sees $sent as the call id in its context', async ({meta, seen}) => {
    const tool = defineTool({name: 'whoami', description: 'Say which call this is', inputSchema: z.object({})}).server(
      async (_input, context) => ({
        called:
          z.looseObject({harnessToolCallId: z.string()}).safeParse(context?.context).data?.harnessToolCallId ?? null,
      }),
    )
    const server = await askingToolProvisioner(async () => ({allowed: false, message: 'no asks here'}), undefined, {
      runFork: () => undefined,
    }).provision([tool], {threadId: 'bridge-thread', provider: 'local-process'})
    try {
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
          params: {name: 'whoami', arguments: {}, ...(meta === undefined ? {} : {_meta: meta})},
        }),
      })
      const reply = ReplySchema.parse(await response.json())

      expect(JSON.parse(reply.result.content[0].text)).toEqual({called: seen})
    } finally {
      await server.close()
    }
  })

  test("Claude Code's permission prompt names the tool use it asks for", async () => {
    const asked: unknown[] = []
    const server = await askingToolProvisioner(
      async (_threadId, ask) => {
        asked.push(ask)
        return {allowed: true}
      },
      undefined,
      {runFork: () => undefined},
    ).provision([], {
      threadId: 'bridge-thread',
      provider: 'local-process',
      permission: {toolName: 'approval_prompt', resolve: () => ({behavior: 'deny'})},
    })
    try {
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
          params: {
            name: 'approval_prompt',
            arguments: {tool_name: 'Bash', input: {command: 'rm -r /tmp/x'}, tool_use_id: 'toolu_1'},
          },
        }),
      })
      const reply = ReplySchema.parse(await response.json())

      expect(JSON.parse(reply.result.content[0].text)).toEqual(expect.objectContaining({behavior: 'allow'}))
      expect(asked).toEqual([
        {action: 'bash', resources: ['rm -r /tmp/x'], metadata: {command: 'rm -r /tmp/x'}, toolCallId: 'toolu_1'},
      ])
    } finally {
      await server.close()
    }
  })
})
