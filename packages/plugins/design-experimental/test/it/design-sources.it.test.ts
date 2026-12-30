import {join} from 'node:path'
import {describe} from 'vitest'
import {once} from 'node:events'
import {globSync} from 'node:fs'
import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {readFile} from 'node:fs/promises'
import {test} from '@conciv/backend-test-utils'

describe('the agent reads a design and the answer names the design source that served it', () => {
  const PLUGIN = '@conciv/plugin-design-experimental'
  const DESIGN = 'https://www.figma.com/design/pricing/Pricing-390?node-id=1-8'
  const PAGE = {tab: 'tab_pricing', route: '/pricing'}
  const PASTED_DESIGN_SOURCE = 'the pasted design'
  const THE_DESIGN_SOURCE = 'the design source'
  const KEY_REFUSED = 'the saved Figma key was refused'
  const THE_FLAT_FLOOR = 1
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

  type Painted = {
    readonly variable: string | null
    readonly named: {readonly refused?: {readonly reads: string; readonly tolerance?: number}}
  }

  type Stated = {
    readonly results: readonly {readonly fills: readonly Painted[]}[]
    readonly served: readonly {readonly designSource: string; readonly read: string}[] | null
    readonly unread: readonly {
      readonly facts: readonly string[]
      readonly instead?: {readonly tools: readonly string[]}
    }[]
  }

  const readPainted = (answered: Pick<Stated, 'results'>) =>
    answered.results.find((row) => row.fills.length > 0)?.fills[0]

  const readNaming = (answered: Stated) => ({
    source: answered.served?.[0]?.designSource ?? null,
    read: answered.served?.[0]?.read ?? null,
    variable: readPainted(answered)?.variable ?? null,
  })

  const readFloor = (answered: Stated): number | string =>
    readPainted(answered)?.named.refused?.tolerance ?? 'it named no floor the two were weighed at'

  const readOffered = (answered: Pick<Stated, 'unread'>): readonly string[] =>
    answered.unread.find((said) => said.facts.includes('tokens'))?.instead?.tools ?? []

  const readPort = (server: ReturnType<typeof createServer>): number => {
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('no fixture port')
    return address.port
  }

  const THE_VERSION_THE_STUB_HOLDS = 'the one version this stub ever serves'

  const figmaFixture = (nodes: unknown) =>
    createServer((request, response) => {
      const url = request.url ?? ''
      const refused = url.includes('/variables/local')
      if (refused) response.statusCode = 403
      response.end(
        JSON.stringify(
          refused
            ? {status: 403, err: 'Invalid scope(s): file_variables:read'}
            : url.includes('/nodes?')
              ? nodes
              : {file: {version: THE_VERSION_THE_STUB_HOLDS}},
        ),
      )
    })

  const servedFresh = {served: [{designSource: PASTED_DESIGN_SOURCE, read: 'fresh', age: JUST_READ}]}

  test('drawn distinguishes a refused name from a missing candidate and keeps distinctive artwork', async ({
    createEngine,
    expect,
  }) => {
    const designSource = 'artwork.json'
    const engine = await createEngine({plugins: [[PLUGIN, {designSource}]]}, {})
    await engine.write(
      'src/artwork.tsx',
      "import {Frame, Check, Camera, WandSparkles} from 'lucide-react'\nexport const Logo55 = () => <svg />",
    )
    const bounds = {x: 0, y: 0, width: 40, height: 40}
    const box = {absoluteBoundingBox: bounds, absoluteRenderBounds: bounds}
    const vector = (id: string, name: string) => ({id, name, type: 'VECTOR', ...box})
    const children = [
      {id: '2560:679', name: 'Frame', type: 'FRAME', ...box, children: [vector('1:9', 'Vector')]},
      vector('1:10', 'Check'),
      vector('1:11', 'check'),
      {...vector('1:12', 'Camera'), fills: [{type: 'IMAGE', imageRef: 'photo'}]},
      vector('1:13', 'wand-sparkles'),
      vector('1:14', 'Logo 55'),
      vector('1:15', 'Other artwork'),
    ]
    const document = {...FRAME.nodes['1:8'].document, ...box, children}
    await engine.write(designSource, JSON.stringify({nodes: {'1:8': {document}}}))

    const common = {local: null, refusedLocal: {name: 'Check', reason: expect.stringContaining('2 of 7 assets')}}
    expect(await engine.session.tool('design_query').call({from: 'drawn', design: DESIGN})).toMatchObject({
      results: [
        {
          key: '2560:679',
          draws: 'vector',
          local: null,
          refusedLocal: {
            names: 'component',
            name: 'Frame',
            pkg: 'lucide-react',
            reason: expect.stringContaining('Figma layer type'),
          },
        },
        common,
        common,
        {draws: 'image', local: null, refusedLocal: {name: 'Camera', reason: expect.stringContaining('image fill')}},
        {local: {name: 'WandSparkles', matched: 'name'}, refusedLocal: null},
        {local: {name: 'Logo55', tier: 'app', file: 'src/artwork.tsx'}, refusedLocal: null},
        {local: null, refusedLocal: null},
      ],
    })
  })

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
      const fresh = {designSource: 'the Figma REST API', readerFormat: 2, readerStatus: 'current'}
      expect(await read()).toMatchObject({served: [{...fresh, read: 'fresh'}]})
      expect(await read()).toMatchObject({served: [{...fresh, read: 'stored'}]})
      const [file] = globSync('**/mapping.db', {cwd: engine.home})
      if (!file) throw new Error('no design store')
      using db = new DatabaseSync(join(engine.home, file))
      db.exec('UPDATE designs SET reader_format = 1')
      expect(await read()).toMatchObject({served: [{...fresh, read: 'stored', readerFormat: 1, readerStatus: 'older'}]})
      refused = true
      expect(await read(true)).toMatchObject({served: [{read: 'stored', readerStatus: 'older'}]})
      refused = false
      db.exec('UPDATE designs SET designSource = NULL, reader_format = NULL')
      expect(await read()).toMatchObject({
        served: [{designSource: 'unknown', read: 'stored', readerFormat: 'unknown', readerStatus: 'unknown'}],
      })
      expect(await read(true)).toMatchObject({served: [{...fresh, read: 'fresh'}]})
      expect(await read()).toMatchObject({served: [{...fresh, read: 'stored'}]})
      version = 'the file was edited and no version was named'
      expect(await read()).toMatchObject({served: [{...fresh, read: 'fresh'}]})
      expect(await read()).toMatchObject({served: [{...fresh, read: 'stored'}]})
      unversioned = true
      expect(await read()).toMatchObject({
        served: [{...fresh, read: 'unchecked', why: expect.stringContaining(NO_VERSION_CHECK)}],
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
    const check = {page: PAGE, region: {model: 'fom', key: '1:8'}}
    expect(await engine.session.tool('design_check').call({...check, document: FRAME})).toMatchObject(servedFresh)
    expect(await engine.session.tool('design_check').call(check)).toMatchObject({served: []})

    expect(await engine.session.tool('design_get').call(asked(null))).toMatchObject({
      served: [],
      unreached: [{designSource: THE_DESIGN_SOURCE, reason: KEY_REFUSED}],
    })
  })

  test('the answers an agent fetches from its own Figma MCP name the fill the REST key cannot, through the call that reads a design and not only through the one that pairs it, and are preferred over a design the store already holds for the same frame', async ({
    createEngine,
    expect,
  }) => {
    const handed = JSON.parse(
      await readFile(new URL('../fixtures/figma-mcp/handed-in.json', import.meta.url), 'utf8'),
    ) as {file: string; coded: string; metadata: string; context: string; variables: string; rested: unknown}
    const design = `https://www.figma.com/design/${handed.file}/Playground?node-id=${handed.coded.replace(':', '-')}`
    const answers = [handed.metadata, handed.context, handed.variables]
    const server = figmaFixture(handed.rested)
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    try {
      const engine = await createEngine(
        {plugins: [[PLUGIN, {pageFromStore: true, figmaApiUrl: `http://127.0.0.1:${String(readPort(server))}`}]]},
        {env: {FIGMA_API_KEY: NOT_A_SAVED_TOKEN}},
      )
      const stated = (document: unknown) =>
        engine.session.tool('design_query').call({from: 'stated', design, limit: 10, document}) as Promise<Stated>

      const key = await stated(undefined)

      expect(
        readNaming(key),
        'the REST key reads the frame and Figma refuses it the variables table, so the design arrives with the fill binding a variable it cannot spell and states the fill names nothing at all',
      ).toEqual({source: 'the Figma REST API', read: 'fresh', variable: null})

      expect(
        readOffered(key),
        'and the call that could not spell it names every tool that takes the answers, so a caller reading what a design states is told to hand them to this call and not only to the one that pairs a design',
      ).toEqual(['design_get', 'design_check', "design_query from: 'stated'", "design_query from: 'drawn'"])

      const pasted = (await engine.session
        .tool('design_get')
        .call({design, page: PAGE, region: null, document: handed.rested})) as Pick<Stated, 'unread'>

      expect(
        readOffered(pasted),
        'a design source that cannot name the variables offers the route whichever source it is: a nodes document pasted in holds no variables table either, and the fact and the reason are the same as the refused key, so the answer it gets is too',
      ).toEqual(['design_get', 'design_check', "design_query from: 'stated'", "design_query from: 'drawn'"])

      const paired = await engine.session.tool('design_get').call({design, page: PAGE, region: null, document: answers})

      expect(
        paired,
        'the answers handed in are read as a design source of their own, over a key that answers for this frame, because a caller that hands answers in for this call meant them to be read',
      ).toMatchObject({served: [{designSource: AGENT_DESIGN_SOURCE, read: 'fresh', age: JUST_READ}]})

      const check = {page: PAGE, region: {model: 'fom', key: handed.coded}}
      expect(await engine.session.tool('design_check').call({...check, document: answers})).toMatchObject({
        served: [{designSource: AGENT_DESIGN_SOURCE, read: 'fresh', age: JUST_READ}],
        unread: expect.arrayContaining([expect.objectContaining({designSource: AGENT_DESIGN_SOURCE})]),
      })
      expect(await engine.session.tool('design_check').call({...check, document: null})).toMatchObject({
        served: [{designSource: 'the Figma REST API', read: 'stored'}],
      })

      const states = await stated(answers)

      expect(
        readNaming(states),
        'stated prefers the answers over the design the store now holds for the same frame, says which of the two it read, and states the variable the design binds the fill to by the name the file defines',
      ).toEqual({source: AGENT_DESIGN_SOURCE, read: 'fresh', variable: 'Other colors/blue/blue-500-10'})

      expect(
        readFloor(states),
        'and the binding reaches the resolver, which weighs a colour the design binds at the floor a binding is read at rather than at the flat one a fill is otherwise weighed at; whether a project token answers is the project vocabulary own business and this engine declares none',
      ).toBeGreaterThan(THE_FLAT_FLOOR)

      const drawn = (document: unknown) =>
        engine.session.tool('design_query').call({from: 'drawn', design, limit: 10, document}) as Promise<
          Pick<Stated, 'served'>
        >

      expect(
        await drawn(answers),
        'drawn takes the answers the caller already holds and reads the design through that door, instead of answering about whatever the store last kept for this frame',
      ).toMatchObject({served: [{designSource: AGENT_DESIGN_SOURCE, read: 'fresh'}]})
      expect(
        await drawn(null),
        'and with no answers handed in it reads the design source exactly as it did before, so the door is the caller’s choice and not a change of default',
      ).toMatchObject({served: [{designSource: 'the Figma REST API', read: 'stored'}]})

      const stored = await stated(null)

      expect(
        readNaming(stored),
        'and the same call with no answers is left exactly as it was before any of this: it reads the design source, says it read the one the store held, and names the fill nothing, so a caller that hands nothing in is never made to',
      ).toEqual({source: 'the Figma REST API', read: 'stored', variable: null})
    } finally {
      server.close()
    }
  })

  test('a design whose node names a page rather than a frame says which page it named, and a frame that genuinely holds nothing is still read as a design', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({plugins: [[PLUGIN, {pageFromStore: true}]]}, {})
    const canvas = {
      nodes: {
        '1:8': {
          document: {
            id: '1:8',
            name: 'Page 1',
            type: 'CANVAS',
            children: [{...FRAME.nodes['1:8'].document, id: '1:9'}],
          },
        },
      },
    }

    expect(
      await engine.session.tool('design_get').failure({
        design: 'https://www.figma.com/design/pricing/Pricing-390?node-id=0-0',
        page: PAGE,
        region: null,
        document: null,
      }),
      'the document root is read from the link alone, so a call pointed at it is refused before any design source is asked and the refusal names what it was pointed at',
    ).toMatchObject({message: expect.stringContaining('the document root 0:0')})

    expect(
      await engine.session.tool('design_get').call(asked(canvas)),
      'a node-id that names a canvas is a page the frames sit on and not a frame, and the design source says which canvas it was handed rather than reading the first frame under it as the design the call named',
    ).toMatchObject({
      served: [],
      unreached: [
        {
          designSource: THE_DESIGN_SOURCE,
          reason: expect.stringContaining('the canvas 1:8, the page named Page 1'),
        },
      ],
    })

    expect(
      await engine.session.tool('design_get').call(asked(FRAME)),
      'a frame that states nothing inside it is a frame all the same, so it is read and served as one and nothing about it is refused',
    ).toMatchObject(servedFresh)
  })
})
