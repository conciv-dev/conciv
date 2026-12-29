import {browserClient, test as base, type BrowserClient, type Engine} from '@conciv/backend-test-utils'
import type {BrowserTab} from '@conciv/protocol/schema/browser-tab'

const CONTROL_EVENT = 'rpc.recorder.control'

type ControlReader = () => Promise<unknown>

type ControlStream = AsyncIterator<{type: string; data: Record<string, unknown>}>

export type RecorderClients = {
  readonly attach: (engine: Engine, page?: () => BrowserTab | undefined) => BrowserClient
  readonly watchControls: (engine: Engine) => Promise<ControlReader>
}

export const test = base.extend<RecorderClients>({
  attach: async ({task: _task}, use) => {
    const attached: BrowserClient[] = []
    await use((engine, page) => {
      const client = browserClient(engine.address.apiBase, {token: engine.address.token, page})
      attached.push(client)
      return client
    })
    for (const client of attached) client.close()
  },
  watchControls: async ({attach}, use) => {
    const streams: ControlStream[] = []
    await use(async (engine) => {
      const subscribed = await attach(engine).rpc.event.subscribe({types: [CONTROL_EVENT]})
      const events: ControlStream = subscribed[Symbol.asyncIterator]()
      streams.push(events)
      await events.next()
      const read = async (): Promise<unknown> => {
        const step = await events.next()
        if (step.done) return undefined
        if (step.value.type === CONTROL_EVENT) return step.value.data
        return read()
      }
      return read
    })
    for (const events of streams) await events.return?.()
  },
})
