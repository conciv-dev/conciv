import {spawn, type ChildProcessWithoutNullStreams} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {createServer, type IncomingMessage, type Server} from 'node:http'
import {createRequire} from 'node:module'
import {createInterface} from 'node:readline'
import {Readable} from 'node:stream'
import {z} from 'zod'
import {test as base} from '@conciv/backend-test-utils'
import {createMCPClient, type MCPClient} from '@tanstack/ai-mcp'
import {stdioTransport} from '@tanstack/ai-mcp/stdio'

export type TaskHub = {request: (method: string, params: Record<string, unknown>) => Promise<unknown>}

const TASK_CAPABLE_ENVELOPE = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientCapabilities': {extensions: {'io.modelcontextprotocol/tasks': {}}},
}

const UNFORWARDED_HEADERS = ['host', 'connection', 'content-length', 'transfer-encoding', 'keep-alive']

const AnswerSchema = z.object({
  id: z.string(),
  result: z.unknown().optional(),
  error: z.object({message: z.string()}).optional(),
})

const ExecuteCallSchema = z.object({
  method: z.literal('tools/call'),
  params: z.object({name: z.literal('execute_typescript')}),
})

function hubArgs(bin: string): string[] {
  return [createRequire(import.meta.url).resolve(bin), 'mcp', 'serve', '--agent', 'claude']
}

function taskCapableHub(child: ChildProcessWithoutNullStreams): TaskHub {
  child.stderr.resume()
  const lines = createInterface({input: child.stdout})
  const exited = once(child, 'exit').then(([code]) => {
    throw new Error(`the hub exited (${String(code)}) before it answered`)
  })
  exited.catch(() => undefined)
  return {
    request: async (method, params) => {
      const id = randomUUID()
      const answered = new Promise<unknown>((resolve, reject) => {
        const read = (line: string): void => {
          const answer = AnswerSchema.safeParse(JSON.parse(line))
          if (!answer.success || answer.data.id !== id) return
          lines.off('line', read)
          const failure = answer.data.error
          if (failure !== undefined) {
            reject(new Error(`${method} failed: ${failure.message}`))
            return
          }
          resolve(answer.data.result)
        }
        lines.on('line', read)
      })
      child.stdin.write(
        `${JSON.stringify({jsonrpc: '2.0', id, method, params: {...params, _meta: TASK_CAPABLE_ENVELOPE}})}\n`,
      )
      return Promise.race([answered, exited])
    },
  }
}

function forwardedHeaders(request: IncomingMessage): Headers {
  const headers = new Headers()
  for (const [name, value] of Object.entries(request.headers)) {
    if (value === undefined || UNFORWARDED_HEADERS.includes(name)) continue
    headers.set(name, Array.isArray(value) ? value.join(', ') : value)
  }
  return headers
}

async function droppingProxy(target: URL): Promise<Server> {
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(Buffer.from(chunk))
    const body = Buffer.concat(chunks).toString()
    const upstream = await fetch(new URL(request.url ?? '/', target), {
      method: request.method,
      headers: forwardedHeaders(request),
      ...(body === '' ? {} : {body}),
    })
    if (ExecuteCallSchema.safeParse(body === '' ? null : JSON.parse(body)).success) {
      await upstream.text()
      request.socket.destroy()
      return
    }
    response.writeHead(upstream.status, Object.fromEntries(upstream.headers))
    if (upstream.body === null) {
      response.end()
      return
    }
    Readable.fromWeb(upstream.body).pipe(response)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server
}

export const test = base.extend<{
  hub: (home: string, published?: 'published') => Promise<MCPClient>
  taskHub: (home: string) => TaskHub
  dropCalls: (mcpUrl: string) => Promise<string>
}>({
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
  taskHub: async ({task: _task}, use) => {
    const children: ChildProcessWithoutNullStreams[] = []
    await use((home) => {
      const child = spawn(process.execPath, hubArgs('@conciv/cli/bin'), {
        env: {CONCIV_HOME: home, HOME: home, PATH: process.env.PATH ?? ''},
      })
      children.push(child)
      return taskCapableHub(child)
    })
    await Promise.all(
      children.map(async (child) => {
        if (child.exitCode !== null) return
        const exit = once(child, 'exit')
        child.stdin.end()
        await exit
      }),
    )
  },
  dropCalls: async ({task: _task}, use) => {
    const servers: Server[] = []
    await use(async (mcpUrl) => {
      const target = new URL(mcpUrl)
      const server = await droppingProxy(target)
      servers.push(server)
      const address = server.address()
      if (address === null || typeof address === 'string') throw new Error('the proxy has no port')
      return new URL(`${target.pathname}${target.search}`, `http://127.0.0.1:${address.port}`).href
    })
    await Promise.all(
      servers.map(async (server) => {
        const closed = once(server, 'close')
        server.closeAllConnections()
        server.close()
        await closed
      }),
    )
  },
})
