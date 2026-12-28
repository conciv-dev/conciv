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
  const NOT_A_SAVED_TOKEN = 'placeholder-for-a-token-no-server-will-be-shown'
  const JUST_READ = 0
  const NO_VERSION_CHECK = 'did not answer, so the design the store already held was served without a version check'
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
    let unversioned = false
    let version = 'unchanged'
    const server = createServer((request, response) => {
      const nodes = request.url?.includes('/nodes?')
      if ((nodes && refused) || (!nodes && unversioned)) response.statusCode = 503
      response.end(JSON.stringify(nodes ? FRAME : {file: {version}}))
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
      version = 'the file was edited and no version was named'
      expect(await read()).toMatchObject({served: {...fresh, read: 'fresh'}})
      expect(await read()).toMatchObject({served: {...fresh, read: 'stored'}})
      unversioned = true
      expect(await read()).toMatchObject({
        served: {...fresh, read: 'unchecked', why: expect.stringContaining(NO_VERSION_CHECK)},
      })
    } finally {
      server.close()
    }
  })

  test('a design passed in as a document is served by the pasted design source, and a design no design source could reach is reported as a refusal with a reason rather than as a design that stated nothing', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({plugins: [[PLUGIN, {pageFromStore: true}]]}, {})
    expect(await engine.session.tool('design_get').call(asked(FRAME))).toMatchObject(servedFresh)

    expect(await engine.session.tool('design_get').call(asked(null))).toMatchObject({
      served: null,
      unreached: [{designSource: THE_DESIGN_SOURCE, reason: KEY_REFUSED}],
    })
  })
})
