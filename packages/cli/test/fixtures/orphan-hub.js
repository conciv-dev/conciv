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

const bail = (why) => {
  process.stderr.write(`${why}\n`)
  hub.kill('SIGKILL')
  sibling.kill('SIGKILL')
  process.exit(1)
}

const answeredOpening = (text) => {
  try {
    const {jsonrpc, id, result} = JSON.parse(text)
    return jsonrpc === '2.0' && id === 1 && result !== undefined
  } catch {
    return false
  }
}

const exitedEarly = () => bail('the hub exited before it answered initialize')
hub.once('exit', exitedEarly)

const lines = createInterface({input: hub.stdout})
hub.stdin.write(
  `${JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {protocolVersion: '2025-11-25', capabilities: {}, clientInfo: {name: 'orphan-check', version: '1'}},
  })}\n`,
)
const [opening] = await once(lines, 'line')
hub.off('exit', exitedEarly)
if (!answeredOpening(opening)) bail(`the hub printed ${opening} instead of an answer to initialize`)

process.stdout.write(`${JSON.stringify({hub: hub.pid, sibling: sibling.pid})}\n`)
