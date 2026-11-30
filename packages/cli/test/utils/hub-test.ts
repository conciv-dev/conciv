import {createRequire} from 'node:module'
import {test as base} from '@conciv/backend-test-utils'
import {createMCPClient, type MCPClient} from '@tanstack/ai-mcp'
import {stdioTransport} from '@tanstack/ai-mcp/stdio'

function hubArgs(bin: string): string[] {
  return [createRequire(import.meta.url).resolve(bin), 'mcp', 'serve', '--agent', 'claude']
}

export const test = base.extend<{hub: (home: string, published?: 'published') => Promise<MCPClient>}>({
  hub: async ({task: _task}, use) => {
    const clients: MCPClient[] = []
    await use(async (home, published) => {
      const client = await createMCPClient({
        transport: stdioTransport({
          command: process.execPath,
          args: hubArgs(published === undefined ? '@conciv/cli/bin' : 'conciv-cli-published/bin'),
          env: {CONCIV_HOME: home, HOME: home},
        }),
      })
      clients.push(client)
      return client
    })
    await Promise.all(clients.map((client) => client.close()))
  },
})
