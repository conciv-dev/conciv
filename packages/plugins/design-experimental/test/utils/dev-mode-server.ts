import {createServer, type IncomingMessage, type Server, type ServerResponse} from 'node:http'

export type Sessions = {
  readonly issue: () => string
  readonly drop: () => void
  readonly live: () => string | null
  readonly issued: () => readonly string[]
}

export type Held = {
  readonly holdNext: () => void
  readonly reached: Promise<void>
  readonly release: () => void
  readonly waited: () => Promise<void>
}

export const makeHeld = (): Held => {
  const gate: {holding: boolean; open: () => void; arrived: () => void} = {
    holding: false,
    open: () => undefined,
    arrived: () => undefined,
  }
  const opened = new Promise<void>((resolve) => (gate.open = resolve))
  const reached = new Promise<void>((resolve) => (gate.arrived = resolve))
  return {
    holdNext: () => {
      gate.holding = true
    },
    reached,
    release: () => gate.open(),
    waited: () => {
      if (!gate.holding) return Promise.resolve()
      gate.holding = false
      gate.arrived()
      return opened
    },
  }
}

const ACCEPTED = 202

const FOUND = 200

const GONE = 404

const NO_SESSION = {jsonrpc: '2.0', error: {code: -32002, message: 'No session found for sessionId'}, id: null}

const NO_PORT = 0

export const makeSessions = (): Sessions => {
  const held: {live: string | null; issued: string[]} = {live: null, issued: []}
  return {
    issue: () => {
      const minted = `session-${String(held.issued.length)}`
      held.live = minted
      held.issued.push(minted)
      return minted
    },
    drop: () => {
      held.live = null
    },
    live: () => held.live,
    issued: () => held.issued,
  }
}

const readBody = (request: IncomingMessage): Promise<string> =>
  new Promise((resolve) => {
    let raw = ''
    request.on('data', (chunk: Buffer) => (raw += chunk.toString('utf8')))
    request.on('end', () => resolve(raw))
  })

const answered = (response: ServerResponse, status: number, body: unknown, session: string | null): void => {
  response.writeHead(status, {
    'content-type': 'application/json',
    ...(session === null ? {} : {'mcp-session-id': session}),
  })
  response.end(JSON.stringify(body))
}

const handshake = (id: unknown) => ({
  jsonrpc: '2.0',
  id,
  result: {
    protocolVersion: '2025-06-18',
    capabilities: {tools: {}},
    serverInfo: {name: 'Figma Dev Mode MCP Server', version: '1.0.0'},
  },
})

const reply = (id: unknown) => ({
  jsonrpc: '2.0',
  id,
  result: {content: [{type: 'text', text: 'the open document'}]},
})

const NO_STREAM = 405

const serve = (
  sessions: Sessions,
  held: Held | null,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> =>
  readBody(request).then(async (raw) => {
    if (request.method !== 'POST') {
      response.writeHead(NO_STREAM).end()
      return
    }
    const message: {method?: string; id?: unknown} | null = raw === '' ? null : JSON.parse(raw)
    if (message?.method === 'initialize') return answered(response, FOUND, handshake(message.id), sessions.issue())
    if (request.headers['mcp-session-id'] !== sessions.live()) return answered(response, GONE, NO_SESSION, null)
    if (message === null || message.id === undefined) {
      response.writeHead(ACCEPTED).end()
      return
    }
    if (held !== null) await held.waited()
    return answered(response, FOUND, reply(message.id), null)
  })

export const devModeServer = (
  sessions: Sessions,
  held: Held | null = null,
): Promise<{readonly server: Server; readonly url: string}> =>
  new Promise((resolve) => {
    const server = createServer((request, response) => void serve(sessions, held, request, response))
    server.listen(NO_PORT, '127.0.0.1', () => {
      const address = server.address()
      const port = address === null || typeof address === 'string' ? NO_PORT : address.port
      resolve({server, url: `http://127.0.0.1:${String(port)}/mcp`})
    })
  })
