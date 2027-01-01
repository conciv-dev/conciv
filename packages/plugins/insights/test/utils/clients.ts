import {test as base, browserClient, type BrowserClient, type Engine} from '@conciv/backend-test-utils'

export const test = base.extend<{connect: (engine: Engine) => BrowserClient['rpc']}>({
  connect: async ({task: _task}, use) => {
    const clients: BrowserClient[] = []
    await use((engine) => {
      const client = browserClient(engine.address.apiBase, {token: engine.address.token})
      clients.push(client)
      return client.rpc
    })
    for (const client of clients) client.close()
  },
})
