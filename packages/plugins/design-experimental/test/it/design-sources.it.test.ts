import {once} from 'node:events'
import {globSync} from 'node:fs'
import {createServer} from 'node:http'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {describe} from 'vitest'
import {test} from '@conciv/backend-test-utils'

describe('the agent reads a design and the answer names the design source that served it', () => {
  const PLUGIN = '@conciv/plugin-design-experimental'
  const DESIGN = 'https://www.figma.com/design/pricing/Pricing-390?node-id=1-8'
  const PAGE = {tab: 'tab_pricing', route: '/pricing'}
  const PASTED_DESIGN_SOURCE = 'the pasted design'
  const THE_DESIGN_SOURCE = 'the design source'
  const KEY_REFUSED = 'the saved Figma key was refused'
  const UNREACHED_MCP = 'http://127.0.0.1:1/mcp'
  const NOT_A_SAVED_TOKEN = 'placeholder-for-a-token-no-server-will-be-shown'
  const JUST_READ = 0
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

  const servedFresh = {served: {designSource: PASTED_DESIGN_SOURCE, read: 'fresh', age: JUST_READ}}

  test('a cached document keeps the reader that wrote it until a successful reread', async ({createEngine, expect}) => {
    let refused = false
    const server = createServer((request, response) => {
      const nodes = request.url?.includes('/nodes?')
      if (nodes && refused) response.statusCode = 503
      response.end(JSON.stringify(nodes ? FRAME : {version: 'unchanged'}))
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('no fixture port')
      const figmaApiUrl = `http://127.0.0.1:${String(address.port)}`
      const engine = await createEngine(
        {plugins: [[PLUGIN, {pageFromStore: true, figmaApiUrl}]]},
        {env: {FIGMA_API_KEY: NOT_A_SAVED_TOKEN}},
      )
      const read = (reread = false) => engine.session.tool('design_get').call({...asked(null), reread})
      const fresh = {designSource: 'the Figma REST API', readerFormat: 1, readerStatus: 'current'}
      expect(await read()).toMatchObject({served: {...fresh, read: 'fresh'}})
      expect(await read()).toMatchObject({served: {...fresh, read: 'stored'}})
      const [file] = globSync('**/mapping.db', {cwd: engine.home})
      if (!file) throw new Error('no design store')
      using db = new DatabaseSync(join(engine.home, file))
      db.exec('UPDATE designs SET reader_format = 0')
      expect(await read()).toMatchObject({served: {...fresh, read: 'stored', readerFormat: 0, readerStatus: 'older'}})
      refused = true
      expect(await read(true)).toMatchObject({served: {read: 'stored', readerStatus: 'older'}})
      refused = false
      db.exec('UPDATE designs SET designSource = NULL, reader_format = NULL')
      expect(await read()).toMatchObject({
        served: {designSource: 'unknown', read: 'stored', readerFormat: 'unknown', readerStatus: 'unknown'},
      })
      expect(await read(true)).toMatchObject({served: {...fresh, read: 'fresh'}})
      expect(await read()).toMatchObject({served: {...fresh, read: 'stored'}})
    } finally {
      server.close()
    }
  })

  test('the cloud design source left out, named without a token, and named at an address nothing answers all answer through the design source behind them, and a design no design source could reach is reported as a refusal with a reason rather than as a design that stated nothing', async ({
    createEngine,
    expect,
  }) => {
    const unasked = await createEngine({plugins: [[PLUGIN, {pageFromStore: true}]]}, {})
    expect(await unasked.session.tool('design_get').call(asked(FRAME))).toMatchObject(servedFresh)

    const untokened = await createEngine({plugins: [[PLUGIN, {pageFromStore: true, figmaMcp: true}]]}, {})
    expect(await untokened.session.tool('design_get').call(asked(FRAME))).toMatchObject(servedFresh)

    const unanswered = await createEngine(
      {plugins: [[PLUGIN, {pageFromStore: true, figmaMcp: true, figmaMcpUrl: UNREACHED_MCP}]]},
      {env: {FIGMA_MCP_TOKEN: NOT_A_SAVED_TOKEN}},
    )
    expect(await unanswered.session.tool('design_get').call(asked(FRAME))).toMatchObject(servedFresh)

    expect(await unanswered.session.tool('design_get').call(asked(null))).toMatchObject({
      served: null,
      unreached: [{designSource: THE_DESIGN_SOURCE, reason: KEY_REFUSED}],
    })
  })
})
