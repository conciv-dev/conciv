import {once} from 'node:events'
import {globSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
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
  const AGENT_DESIGN_SOURCE = 'the Figma MCP the agent holds'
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
    const server = createServer((request, response) => {
      const nodes = request.url?.includes('/nodes?')
      if ((nodes && refused) || (!nodes && unversioned)) response.statusCode = 503
      response.end(JSON.stringify(nodes ? FRAME : {versions: [{id: 'unchanged'}]}))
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

  test('the answers an agent fetches from its own Figma MCP name the fill the REST key cannot, through the call that reads a design and not only through the one that pairs it', async ({
    createEngine,
    expect,
  }) => {
    const handed = JSON.parse(
      await readFile(new URL('../fixtures/figma-mcp/handed-in.json', import.meta.url), 'utf8'),
    ) as {file: string; coded: string; metadata: string; context: string; variables: string}
    const design = `https://www.figma.com/design/${handed.file}/Playground?node-id=${handed.coded.replace(':', '-')}`
    const answers = [handed.metadata, handed.context, handed.variables]
    const engine = await createEngine({plugins: [[PLUGIN, {pageFromStore: true}]]}, {})

    const paired = await engine.session.tool('design_get').call({design, page: PAGE, region: null, document: answers})

    expect(
      paired,
      'the three answers handed in are read as a design source of their own, so the design arrives where no Figma key of ours could reach it',
    ).toMatchObject({served: {designSource: AGENT_DESIGN_SOURCE, read: 'fresh', age: JUST_READ}})

    const stated = (document: unknown) =>
      engine.session.tool('design_query').call({from: 'stated', design, limit: 10, document})

    const states = (await stated(answers)) as {
      results: readonly {key: string; fills: readonly {variable: string | null; named: {why?: string}}[]}[]
      served: {designSource: string} | null
    }
    const painted = states.results.find((row) => row.fills.length > 0)

    expect(
      {source: states.served?.designSource, variable: painted?.fills[0]?.variable},
      'stated reads the answers handed to it, so the fill the REST key answers as unnamed states the variable the design binds it to, by the name the file defines',
    ).toEqual({source: AGENT_DESIGN_SOURCE, variable: 'Other colors/blue/blue-500-10'})

    expect(
      painted?.fills[0]?.named.why,
      'and the binding reaches the resolver, which weighs a colour the design binds against the token it names rather than against any colour that happens to sit near it; whether a project token answers is the project vocabulary s business and this engine declares none',
    ).toContain('the design binds')

    await expect(
      stated(null),
      'the same call without the answers reads the design source, which here has no key at all, so it refuses by naming that rather than answering a design it never read',
    ).rejects.toThrow(KEY_REFUSED)
  })
})
