import {writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {test as base, vi, type TestAPI} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {makeBrowserEngineConnection, makeEngineRpcClient, type EngineClient} from '@conciv/client'
import type {SocketPage} from '@conciv/protocol'
import {
  browserClient,
  createEngine,
  engineFixture,
  type BrowserClient,
  type Engine,
  type EngineFixtures,
  type EngineStart,
  type StartedEngine,
} from '@internal/engine-kit'
import {createBackend} from '../../src/backend.js'
import type {LoginAnnouncement} from '../../src/engine/engine-login.js'
import type {ConcivConfig} from '@conciv/types/config-types'
import type {DrainContext} from 'evlog'
import {CONCIV_CLIENT_HEADER, CONCIV_ORIGIN_HEADER} from '@conciv/types/chat-types'
import {CONCIV_AUTH_TOKEN_QUERY_PARAM} from '@conciv/types/rpc-types'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'

const BROWSER_TAB = 'tab_00000000-0000-4000-8000-000000000001'

type Launched = {engine: Engine; client: EngineClient}

type Running = {started: StartedEngine; client: BrowserClient}

async function stopAll(running: Running[]): Promise<void> {
  for (const {client} of running) client.close()
  const stopped = await Promise.allSettled(running.map(({started}) => started.stop()))
  const failures = stopped.flatMap((outcome) => (outcome.status === 'rejected' ? [outcome.reason] : []))
  if (failures.length > 0) throw new AggregateError(failures, 'a launched engine did not stop cleanly')
}

type Fixtures = EngineFixtures & {
  engine: Engine
  launch: (config?: ConcivConfig, options?: EngineStart) => Promise<Launched>
  announced: (
    announce: (announcement: LoginAnnouncement) => void,
    config?: ConcivConfig,
    logDrain?: (context: DrainContext) => void,
  ) => Promise<Engine>
  engineAt: (pageUrl: string) => Promise<Engine>
  connect: (engine: Engine) => EngineClient
  untrusted: (engine: Engine, page?: SocketPage) => BrowserClient
  agentPath: (bins: string[]) => string
  openTab: (engine: Engine) => Promise<void>
  mcpAgent: (engine: Engine, headers?: Record<string, string>) => Promise<Client>
  fakeTimers: (config: Parameters<typeof vi.useFakeTimers>[0]) => void
}

export const test: TestAPI<Fixtures> = base.extend<Fixtures>({
  createEngine: engineFixture(createBackend),
  engine: async ({task: _task}, use) => {
    const started = await createEngine(createBackend)
    await use(started)
    await started.stop()
  },
  announced: async ({task: _task}, use) => {
    const started: StartedEngine[] = []
    await use(async (announce, config, logDrain) => {
      const engine = await createEngine((start) => createBackend({...start, announce, logDrain}), config)
      started.push(engine)
      return engine
    })
    await Promise.all(started.map((engine) => engine.stop()))
  },
  engineAt: async ({task: _task}, use) => {
    const started: StartedEngine[] = []
    await use(async (pageUrl) => {
      const engine = await createEngine((start) => createBackend({...start, pageUrl: () => pageUrl}))
      started.push(engine)
      return engine
    })
    await Promise.all(started.map((engine) => engine.stop()))
  },
  launch: async ({task: _task}, use) => {
    const running: Running[] = []
    await use(async (config, options) => {
      const started = await createEngine(createBackend, config, options)
      const client = browserClient(started.address.apiBase, {token: started.address.token})
      running.push({started, client})
      return {engine: started, client: client.rpc}
    })
    await stopAll(running)
  },
  connect: async ({task: _task}, use) => {
    const clients: BrowserClient[] = []
    await use((engine) => {
      const client = browserClient(engine.address.apiBase, {
        token: engine.address.token,
        session: () => engine.session.id,
      })
      clients.push(client)
      return client.rpc
    })
    for (const client of clients) client.close()
  },
  openTab: async ({task: _task}, use) => {
    const opened: Array<{client: BrowserClient; gone: AbortController; closed: Promise<unknown>}> = []
    await use(async (engine) => {
      const client = browserClient(engine.address.apiBase, {token: engine.address.token})
      const changes = (await client.rpc.tabs.changes())[Symbol.asyncIterator]()
      await changes.next()
      const gone = new AbortController()
      const tab = {id: BROWSER_TAB, url: 'http://localhost:5173/', title: 'Home', focused: true, visible: true}
      const closed = client.rpc.tabs
        .open({sessionId: engine.session.id, connectionId: 'widget-1', tab}, {signal: gone.signal})
        .catch(() => 'closed')
      opened.push({client, gone, closed})
      await changes.next()
      await changes.return?.()
    })
    for (const {client, gone, closed} of opened) {
      gone.abort()
      await closed
      client.close()
    }
  },
  mcpAgent: async ({task: _task}, use) => {
    const clients: Client[] = []
    await use(async (engine, headers = {[CONCIV_ORIGIN_HEADER]: 'hub', [CONCIV_CLIENT_HEADER]: 'terminal'}) => {
      const url = new URL('/api/mcp', engine.address.apiBase)
      url.searchParams.set(CONCIV_AUTH_TOKEN_QUERY_PARAM, engine.address.token)
      const client = new Client({name: 'conciv-test', version: '0.0.0'})
      await client.connect(new StreamableHTTPClientTransport(url, {requestInit: {headers}}))
      clients.push(client)
      return client
    })
    await Promise.all(clients.map((client) => client.close()))
  },
  agentPath: async ({task: _task}, use) => {
    await use((bins) => {
      const folder = tempDir('agent-bin-')
      for (const bin of bins) writeFileSync(join(folder, bin), '#!/bin/sh\nexit 0\n', {mode: 0o755})
      return folder
    })
  },
  untrusted: async ({task: _task}, use) => {
    const clients: BrowserClient[] = []
    await use((engine, page) => {
      const connection = makeBrowserEngineConnection(new URL(engine.address.apiBase).origin, {page: () => page})
      const client = {rpc: makeEngineRpcClient(() => connection), close: connection.dispose}
      clients.push(client)
      return client
    })
    for (const client of clients) client.close()
  },
  fakeTimers: async ({task: _task}, use) => {
    await use((config) => {
      vi.useFakeTimers(config)
    })
    vi.useRealTimers()
  },
})
