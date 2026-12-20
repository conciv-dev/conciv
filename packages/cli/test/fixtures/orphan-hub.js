import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createInterface} from 'node:readline'

const [bin, home] = process.argv.slice(2)

const hub = spawn(process.execPath, [bin, 'mcp', 'serve', '--agent', 'claude'], {
  env: {CONCIV_HOME: home, HOME: home, PATH: process.env.PATH ?? ''},
  stdio: ['pipe', 'pipe', 'ignore'],
})

const sibling = spawn(process.execPath, ['-e', 'setTimeout(() => undefined, 120_000)'], {
  stdio: ['ignore', 'ignore', 'ignore', hub.stdin],
})

const lines = createInterface({input: hub.stdout})
hub.stdin.write(
  `${JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {protocolVersion: '2025-11-25', capabilities: {}, clientInfo: {name: 'orphan-check', version: '1'}},
  })}\n`,
)
await once(lines, 'line')

process.stdout.write(`${JSON.stringify({hub: hub.pid, sibling: sibling.pid})}\n`)
