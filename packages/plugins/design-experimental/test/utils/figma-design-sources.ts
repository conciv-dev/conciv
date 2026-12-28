import {createHash} from 'node:crypto'
import {once} from 'node:events'
import {globSync, readFileSync} from 'node:fs'
import {createServer, type IncomingMessage, type ServerResponse} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {PNG} from 'pngjs'
import {z} from 'zod'

const SwitchSchema = z.object({origin: z.url(), mode: z.enum(['rest', 'white', 'clear', 'close'])})

declare module 'vitest/browser' {
  interface BrowserCommands {
    openFigmaDesignSources: () => Promise<string>
    changeFigmaDesignSource: (input: z.infer<typeof SwitchSchema>) => Promise<void>
    setOlderReader: (root: string) => Promise<void>
  }
}

const picture = (fill: number) => {
  const png = new PNG({width: 390, height: 1907})
  png.data.fill(fill)
  return PNG.sync.write(png)
}

async function answerMcp(request: {req: IncomingMessage; res: ServerResponse}, fixture: {screenshot: Buffer | null}) {
  const {req, res} = request
  if (req.method !== 'POST') {
    res.writeHead(405).end()
    return
  }
  const mcp = new McpServer({name: 'Figma Dev Mode', version: '1.0.0'})
  const {screenshot} = fixture
  if (screenshot !== null)
    mcp.registerTool('get_screenshot', {}, async () => ({
      content: [{type: 'image', mimeType: 'image/png', data: screenshot.toString('base64')}],
    }))
  const transport = new StreamableHTTPServerTransport({sessionIdGenerator: undefined, enableJsonResponse: true})
  await mcp.connect(transport)
  await transport.handleRequest(req, res)
}

function restReply(path: string, input: {origin: string; document: string}) {
  if (path.startsWith('/images/')) return JSON.stringify({images: {'1:8': input.origin + '/png'}})
  if (path.includes('/nodes?')) return input.document
  if (path.includes('/variables/')) return JSON.stringify({meta: {variables: {}}})
  if (path.endsWith('/meta'))
    return JSON.stringify({file: {version: createHash('sha256').update(input.document).digest('hex')}})
  return JSON.stringify({})
}

async function openDesignSources() {
  const shots = {white: picture(255), clear: picture(0), rest: null}
  const document = readFileSync('test/fixtures/figma/pricing.json', 'utf8')
  let screenshot: Buffer | null = null
  const server = createServer((req, res) => {
    const {url = ''} = req
    if (url === '/desktop') {
      void answerMcp({req, res}, {screenshot}).catch(() => res.destroy())
      return
    }
    if (url === '/png') {
      res.setHeader('content-type', 'image/png')
      res.end(shots.white)
      return
    }
    res.setHeader('content-type', 'application/json')
    res.end(restReply(url, {origin, document}))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('no fixture port')
  const origin = 'http://127.0.0.1:' + String(address.port)
  return {
    origin,
    server,
    change: (mode: keyof typeof shots) => {
      screenshot = shots[mode]
    },
  }
}

export function figmaCommands() {
  const fixtures = new Map<string, Awaited<ReturnType<typeof openDesignSources>>>()
  return {
    async openFigmaDesignSources() {
      const fixture = await openDesignSources()
      fixtures.set(fixture.origin, fixture)
      return fixture.origin
    },
    async changeFigmaDesignSource(_context: unknown, input: unknown) {
      const {origin, mode} = SwitchSchema.parse(input)
      const fixture = fixtures.get(origin)
      if (!fixture) throw new Error('no Figma fixture')
      if (mode === 'close') {
        fixtures.delete(origin)
        await fixture.server[Symbol.asyncDispose]()
      } else fixture.change(mode)
    },
    async setOlderReader(_context: unknown, input: unknown) {
      const root = z
        .string()
        .regex(/^conciv-kit-[a-z0-9]+$/iu)
        .parse(input)
      const home = join(tmpdir(), root, '.conciv', 'home')
      const [file] = globSync('**/mapping.db', {cwd: home})
      if (!file) throw new Error('no design store')
      using db = new DatabaseSync(join(home, file))
      db.exec('UPDATE designs SET reader_format=0')
    },
  }
}
