import {spawn, type ChildProcessWithoutNullStreams} from 'node:child_process'
import {once} from 'node:events'
import {createRequire} from 'node:module'
import {createInterface} from 'node:readline'
import {z} from 'zod'
import {test as base} from '@conciv/backend-test-utils'
import {createMCPClient, type MCPClient} from '@tanstack/ai-mcp'
import {stdioTransport} from '@tanstack/ai-mcp/stdio'

type RawHub = {
  request: (method: string, params: Record<string, unknown>) => Promise<unknown>
  notify: (method: string, params: Record<string, unknown>) => void
  write: (message: Record<string, unknown>) => void
  heard: () => unknown[]
}

const AnswerSchema = z.object({id: z.number(), result: z.unknown().optional(), error: z.unknown().optional()})

function hubArgs(agent = 'claude'): string[] {
  return [createRequire(import.meta.url).resolve('@conciv/cli/bin'), 'mcp', 'serve', '--agent', agent]
}

function rawHub(child: ChildProcessWithoutNullStreams): RawHub {
  child.stderr.resume()
  const lines = createInterface({input: child.stdout})
  const sent = {count: 0}
  const heard: unknown[] = []
  lines.on('line', (line) => heard.push(JSON.parse(line)))
  return {
    request: (method, params) => {
      sent.count += 1
      const id = sent.count
      const answered = new Promise<unknown>((resolve) => {
        const read = (line: string): void => {
          const answer = AnswerSchema.safeParse(JSON.parse(line))
          if (!answer.success || answer.data.id !== id) return
          lines.off('line', read)
          resolve(answer.data.error ?? answer.data.result)
        }
        lines.on('line', read)
      })
      child.stdin.write(`${JSON.stringify({jsonrpc: '2.0', id, method, params})}\n`)
      return answered
    },
    notify: (method, params) => {
      child.stdin.write(`${JSON.stringify({jsonrpc: '2.0', method, params})}\n`)
    },
    write: (message) => {
      child.stdin.write(`${JSON.stringify(message)}\n`)
    },
    heard: () => [...heard],
  }
}

export const test = base.extend<{
  hub: (home: string, agent?: string, env?: Record<string, string>) => Promise<MCPClient>
  rawHub: (home: string, agent?: string) => RawHub
}>({
  hub: async ({task: _task}, use) => {
    const clients: MCPClient[] = []
    await use(async (home, agent, env = {}) => {
      const client = await createMCPClient({
        transport: stdioTransport({
          command: process.execPath,
          args: hubArgs(agent),
          env: {...env, CONCIV_HOME: home, HOME: home},
        }),
      })
      clients.push(client)
      return client
    })
    await Promise.all(clients.map((client) => client.close()))
  },
  rawHub: async ({task: _task}, use) => {
    const children: ChildProcessWithoutNullStreams[] = []
    await use((home, agent) => {
      const child = spawn(process.execPath, hubArgs(agent), {
        env: {CONCIV_HOME: home, HOME: home, PATH: process.env.PATH ?? ''},
      })
      children.push(child)
      return rawHub(child)
    })
    await Promise.all(
      children.map(async (child) => {
        if (child.exitCode !== null) return
        const exited = once(child, 'exit')
        child.stdin.end()
        await exited
      }),
    )
  },
})
