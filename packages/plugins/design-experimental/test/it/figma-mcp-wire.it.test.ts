import {once} from 'node:events'
import {createServer, type IncomingHttpHeaders} from 'node:http'
import {describe} from 'vitest'
import {browserClient, test} from '@conciv/backend-test-utils'
import {LogEvent} from '@conciv/protocol'

describe('what the Figma MCP design source puts on the wire', () => {
  const PLUGIN = '@conciv/plugin-design-experimental'
  const DESIGN = 'https://www.figma.com/design/pricing/Pricing-390?node-id=1-8'
  const PAGE = {tab: 'tab_pricing', route: '/pricing'}
  const NOT_A_SAVED_TOKEN = 'placeholder-for-a-token-no-server-is-shown-and-no-line-may-print'
  const BUNDLE_HEADER = 'x-figma-plugin-bundle'
  const CLOUD_PATH = '/figma-mcp'
  const DESKTOP_PATH = '/figma-desktop'
  const UNTOKENED_PATH = '/figma-mcp-without-a-saved-token'
  const DESIGN_SOURCE_UNANSWERED =
    'the Figma MCP did not answer, the REST API answers behind the local design sources instead'
  const DESIGN_SOURCE_UNTOKENED =
    'the project asked for the Figma MCP and no access token is saved, the REST API answers instead'
  const FRAME = {
    nodes: {
      '1:8': {
        document: {
          id: '1:8',
          name: 'Pricing / 390',
          type: 'FRAME',
          absoluteBoundingBox: {x: 0, y: 0, width: 390, height: 600},
        },
      },
    },
  }

  const asked = (document: unknown) => ({design: DESIGN, page: PAGE, region: null, document})

  type Arrived = {readonly method: string; readonly path: string; readonly headers: IncomingHttpHeaders}

  const recordingListener = async () => {
    const arrived: Arrived[] = []
    const server = createServer((request, response) => {
      arrived.push({method: request.method ?? '', path: request.url ?? '', headers: request.headers})
      response.writeHead(500, {'content-type': 'application/json'})
      response.end('{"recorded":"this listener records what arrived and refuses the connection"}')
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('the recording listener took no port')
    const origin = `http://127.0.0.1:${String(address.port)}`
    return {
      url: (path: string) => `${origin}${path}`,
      first: (path: string) => arrived.find((request) => request.path === path),
      count: (path: string) => arrived.filter((request) => request.path === path).length,
      close: async () => {
        server.closeAllConnections()
        await new Promise<void>((done, failed) => {
          server.close((error) => (error === undefined || error === null ? done() : failed(error)))
        })
      },
    }
  }

  test('the cloud design source carries the saved token as a bearer credential beside its plugin bundle, the desktop design source carries no credential header at all, a design source with no saved token is never dialled, and the token reaches no log row, no error and no answer', async ({
    createEngine,
    expect,
  }) => {
    const listener = await recordingListener()
    const links: Array<() => void> = []
    try {
      const cloud = await createEngine(
        {
          logLevel: 'info',
          plugins: [[PLUGIN, {pageFromStore: true, figmaMcp: true, figmaMcpUrl: listener.url(CLOUD_PATH)}]],
        },
        {env: {FIGMA_MCP_TOKEN: NOT_A_SAVED_TOKEN}},
      )
      const link = browserClient(cloud.address.apiBase, {token: cloud.address.token})
      links.push(link.close)
      const rpc = link.rpc
      const unanswered = await rpc.logs.tail({where: `message == "${DESIGN_SOURCE_UNANSWERED}"`})
      const told = unanswered.next()
      const served = await cloud.session.tool('design_get').call(asked(FRAME))
      const dialled = listener.first(CLOUD_PATH)

      expect(
        dialled?.method,
        'an MCP handshake is a POST of the initialize request to the endpoint the design source names',
      ).toBe('POST')
      expect(
        dialled?.headers.authorization,
        'the saved token reaches the wire as a bearer credential in the header the server reads it from',
      ).toBe(`Bearer ${NOT_A_SAVED_TOKEN}`)
      expect(
        dialled?.headers[BUNDLE_HEADER],
        'and it carries the plugin bundle the cloud design source states beside it, so the credential is not the only thing this design source is known by',
      ).toBe('figma_prod@2_2_211')

      const line = (await told).value

      expect(LogEvent.parse(line).message, 'the design source that refused is the design source the log names').toBe(
        DESIGN_SOURCE_UNANSWERED,
      )
      expect(
        JSON.stringify(line),
        'the refusal is written down with the server it dialled and never with the credential it dialled it with',
      ).not.toContain(NOT_A_SAVED_TOKEN)
      expect(JSON.stringify(line)).toContain(listener.url(CLOUD_PATH))
      await unanswered.return()

      expect(
        JSON.stringify(served),
        'the answer a caller reads carries no credential, however the design source it tried behind it failed',
      ).not.toContain(NOT_A_SAVED_TOKEN)

      const refused = await cloud.session.tool('design_get').call(asked(null))

      expect(
        JSON.stringify(refused),
        'and neither does the refusal a caller reads when no design source could reach the design at all',
      ).not.toContain(NOT_A_SAVED_TOKEN)
      expect(
        (await rpc.logs.query({text: listener.url(CLOUD_PATH), limit: 10})).events.length,
        'the stored rows hold this design source and are searchable by the text they carry',
      ).toBeGreaterThan(0)
      expect(
        (await rpc.logs.query({text: NOT_A_SAVED_TOKEN, limit: 10})).events,
        'and no stored row holds the token, by any field or any message',
      ).toEqual([])

      const desktop = await createEngine(
        {
          logLevel: 'info',
          plugins: [
            [
              PLUGIN,
              {pageFromStore: true, figmaDesktopServer: true, figmaDesktopServerUrl: listener.url(DESKTOP_PATH)},
            ],
          ],
        },
        {},
      )
      await desktop.session.tool('design_get').call(asked(FRAME))
      const nearby = listener.first(DESKTOP_PATH)

      expect(nearby?.method, 'the desktop design source dials the same way').toBe('POST')
      expect(
        nearby?.headers.authorization,
        'the desktop design source holds no token, so it sends no credential header at all rather than an empty bearer',
      ).toBeUndefined()
      expect(
        nearby?.headers[BUNDLE_HEADER],
        'and it states no plugin bundle either: that header belongs to the cloud design source alone',
      ).toBeUndefined()

      const untokened = await createEngine(
        {
          logLevel: 'info',
          plugins: [[PLUGIN, {pageFromStore: true, figmaMcp: true, figmaMcpUrl: listener.url(UNTOKENED_PATH)}]],
        },
        {},
      )
      const untokenedLink = browserClient(untokened.address.apiBase, {token: untokened.address.token})
      links.push(untokenedLink.close)
      const unsaved = await untokenedLink.rpc.logs.tail({where: `message == "${DESIGN_SOURCE_UNTOKENED}"`})
      const asksForATokenItHasNot = unsaved.next()
      await untokened.session.tool('design_get').call(asked(FRAME))

      expect(
        LogEvent.parse((await asksForATokenItHasNot).value).message,
        'the design source was asked for and said it holds no token, so the step that would dial it was reached and declined',
      ).toBe(DESIGN_SOURCE_UNTOKENED)
      await unsaved.return()
      expect(
        listener.count(UNTOKENED_PATH),
        'a cloud design source the project asked for with no token saved is never dialled, so there is no request on the wire to carry an empty credential',
      ).toBe(0)
    } finally {
      for (const close of links) close()
      await listener.close()
    }
  })
})
