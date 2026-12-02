import {createRequire} from 'node:module'
import {Client} from '@modelcontextprotocol/client'
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio'
import {test as base} from '@conciv/backend-test-utils'

export const test = base.extend<{hub: (home: string) => Promise<Client>}>({
  hub: async ({task: _task}, use) => {
    const clients: Client[] = []
    await use(async (home) => {
      const client = new Client({name: 'hub-it', version: '0.0.0'})
      await client.connect(
        new StdioClientTransport({
          command: process.execPath,
          args: [createRequire(import.meta.url).resolve('@conciv/cli/bin'), 'mcp', 'serve', '--agent', 'claude'],
          env: {CONCIV_HOME: home, HOME: home},
        }),
      )
      clients.push(client)
      return client
    })
    await Promise.all(clients.map((client) => client.close()))
  },
})
