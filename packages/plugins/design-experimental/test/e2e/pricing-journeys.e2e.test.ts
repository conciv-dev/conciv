import {z} from 'zod'
import {describe, expect} from 'vitest'
import {commands} from 'vitest/browser'
import {BrowserTabId} from '@conciv/types/chat-types'
import {buildTypePricing} from './scenarios/pricing-type.js'
import {renderTestApp} from '@internal/frontend-test-utils/app'
import {pageTestPlugin} from '@internal/plugin-page/test-utils'
import {buildColourPricing} from './scenarios/pricing-colour.js'
import {buildCornerPricing} from './scenarios/pricing-corner.js'
import {buildRadiusPricing} from './scenarios/pricing-radius.js'
import pricingDocument from '../fixtures/figma/pricing.json?raw'
import {type EngineFixtures, test} from '@conciv/backend-test-utils'
import {buildIncompletePricing} from './scenarios/pricing-incomplete.js'
import {buildCompletePricing, buildUnbuiltPricing} from './scenarios/pricing-complete.js'

describe('the design tools are asked about a pricing page a browser renders', () => {
  const DESIGN_SOURCE = 'design/pricing.json'
  const FIXTURE_DESIGN_SOURCE = 'the design document on disk'
  const DESIGN_FILE = 'YEMLsU38sLNpNXfJbUQmmj'
  const DESIGN = `https://www.figma.com/design/${DESIGN_FILE}/Pricing-390?node-id=1-8`
  const FRAME = '1:8'
  const HEADER = '1:9'
  const BADGE = '1:10'
  const BADGE_TEXT = 'I1:10;1:3'
  const HEADLINE = '1:12'
  const CARDS: readonly string[] = ['1:14', '1:53', '1:96']
  const EVERY_ROW = 1000
  const DESIGN_WIDTH = 390
  const NARROW_WIDTH = 375
  const NOTHING_BEYOND_THE_ROOT = 'the page read nothing of this model beyond its root, so there was nothing to pair'
  const AMONG_THE_REFUSED_ON_AN_UNBUILT_PAGE: readonly string[] = ['1:33', 'I1:35;1:6', 'I1:35;1:5', 'I1:39;1:6']
  const REFUSED_ON_AN_UNBUILT_PAGE = 135
  const PAGE_PLUGIN = '@internal/plugin-page'
  const NOTHING = 0
  const ALPHA_OF_A_PIXEL = 3
  const BYTES_OF_A_PIXEL = 4
  const DESIGN_FILL = '#f7f7f7'
  const PAGE_FILL = 'rgb(199, 224, 255)'
  const SOURCE_PAIRING = 'the source pairing'
  const DESIGN_FACE = 'Inter'
  const PAGE_FACE = 'Georgia'
  const BADGE_RADIUS = '--radius-badge'
  const ONE_CAUSE = 1
  const BADGE_STATED = {width: 56, height: 20}
  const BADGE_TEXT_STATED = {width: 40, height: 16}
  const BADGE_WHOLE = BADGE_STATED.width * BADGE_STATED.height
  const BADGE_OUTSIDE_ITS_TEXT = BADGE_WHOLE - BADGE_TEXT_STATED.width * BADGE_TEXT_STATED.height
  const BADGE_CORNERS_DIFFER = 28

  const PicturedSchema = z.discriminatedUnion('pictured', [
    z.looseObject({pictured: z.literal('crops'), difference: z.string().min(1), alike: z.boolean()}),
    z.looseObject({pictured: z.literal('sides'), reason: z.string().min(1)}),
    z.looseObject({pictured: z.literal('unread'), reason: z.string().min(1)}),
  ])

  const RefusedSchema = z.looseObject({
    reads: z.string().min(1),
    states: z.string().optional(),
    renders: z.string().nullable().optional(),
  })

  const HintSchema = z.looseObject({kind: z.string().min(1), refused: RefusedSchema.optional()})

  const WeighedSchema = z.looseObject({pixels: z.number().int().nonnegative()})

  const GotSchema = z.looseObject({
    design: z.object({file: z.string().min(1), node: z.string().min(1)}),
    served: z.array(z.looseObject({designSource: z.string().min(1), read: z.string().min(1)})),
    measured: z.array(z.number().int().positive()),
    regions: z.array(z.string()),
    unanswered: z.array(z.looseObject({design: z.looseObject({node: z.string().min(1)}), reason: z.string().min(1)})),
    pending: z.array(z.string()),
    unpaired: z.array(z.string()),
    overclaimed: z.array(z.looseObject({at: z.string().min(1), by: z.array(z.string().min(1))})),
    unserved: z.array(z.looseObject({width: z.number(), reason: z.string().min(1)})),
    unreached: z.array(z.looseObject({designSource: z.string().min(1), reason: z.string().min(1)})),
    unreadDesignSources: z.array(z.string().min(1)),
    radiusHints: z.number().int().nonnegative(),
    typeHints: z.array(
      z.looseObject({design: z.string().min(1), states: z.string().nullable(), asks: z.string().nullable()}),
    ),
    painted: z.array(z.looseObject({design: z.string().min(1), target: z.string().min(1), refused: RefusedSchema})),
    places: z.array(z.looseObject({source: z.unknown(), unread: z.string().nullable()})),
  })

  const GroupSchema = z.looseObject({
    kind: z.string().min(1),
    keys: z.array(z.string().min(1)),
    hint: HintSchema,
    saw: z.string().min(1),
    pictures: PicturedSchema,
  })

  const EvaluatedSchema = z.looseObject({
    width: z.number().int().positive(),
    unevaluable: z.array(z.looseObject({key: z.string().min(1), reason: z.string().min(1)})),
  })

  const CheckedSchema = z.looseObject({
    measured: GotSchema.shape.measured,
    departures: z.array(GroupSchema),
    declinedGaps: z.record(z.string(), z.string().min(1)),
    evaluated: z.array(EvaluatedSchema),
    pairing: z.string().min(1),
    pixelsPage: z.string().nullable(),
    pixelsDesign: z.string().nullable(),
    compared: z.boolean(),
    cardPairs: z.number().int().nonnegative(),
    pictures: z.discriminatedUnion('held', [
      z.looseObject({held: z.literal('folder'), folder: z.string().min(1), suffix: z.string().min(1)}),
      z.looseObject({held: z.literal('unread'), reason: z.string().min(1)}),
    ]),
    unpaired: z.array(z.string()),
  })

  const EdgesSchema = z.looseObject({
    total: z.number().int().nonnegative(),
    unpairedLeft: z.array(z.string().min(1)),
    emptyReasons: z.array(z.string().min(1)),
    leftKeys: z.array(z.string().min(1)),
    pagePerDesign: z.record(z.string(), z.string().nullable()),
  })

  const CatalogSchema = z.looseObject({
    components: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
    unresolved: z.number().int().nonnegative(),
  })

  const TabOpenedSchema = z.object({
    tabId: BrowserTabId,
    tab: z.object({id: BrowserTabId, url: z.string().min(1)}),
  })

  const RepliedSchema = z.looseObject({
    content: z.array(z.looseObject({type: z.string().min(1), text: z.string().optional()})),
    isError: z.boolean().optional(),
  })

  const JobsSchema = z.looseObject({
    jobs: z.array(z.looseObject({job: z.string().min(1), status: z.string().min(1), output: z.string().optional()})),
  })

  const OutputSchema = z.looseObject({result: z.unknown()})

  const TruncatedSchema = z.looseObject({'conciv:truncated': z.literal(true), reason: z.string().min(1)})

  type Checked = z.infer<typeof CheckedSchema>

  type Departed = z.infer<typeof GroupSchema>

  type Engine = Awaited<ReturnType<EngineFixtures['createEngine']>>

  type Journey = {
    readonly engine: Engine
    readonly agent: ReturnType<Engine['outside']>
    readonly page: {readonly tab: string; readonly route: string}
  }

  async function openPricing(input: {
    readonly createEngine: EngineFixtures['createEngine']
    readonly build: () => HTMLElement
    readonly figma?: Record<string, string | boolean>
  }): Promise<Journey> {
    const designSources = input.figma ?? {designSource: DESIGN_SOURCE}
    const engine = await input.createEngine(
      {
        plugins: [['@conciv/plugin-design-experimental', designSources], '@conciv/plugin-viewport'],
      },
      {
        plugins: [PAGE_PLUGIN],
        env: input.figma === undefined ? {} : {FIGMA_API_KEY: 'fixture'},
      },
    )
    if (input.figma === undefined) await engine.write(DESIGN_SOURCE, pricingDocument)
    const opened = await engine.event('tab.opened')
    input.build()
    await renderTestApp({engine, plugins: [pageTestPlugin], initialEntries: [`/panel/${engine.session.id}?open=true`]})
    const arrived = TabOpenedSchema.parse((await opened.arrived).data)
    const route = URL.parse(arrived.tab.url)?.pathname ?? arrived.tab.url
    return {engine, agent: engine.outside({tab: arrived.tabId}), page: {tab: arrived.tabId, route}}
  }

  async function runProgram(input: {readonly journey: Journey; readonly program: string}) {
    const replied = RepliedSchema.parse(await input.journey.agent.execute(input.program, {waitJob: true}))
    const text = replied.content.map((part) => part.text ?? '').join('')
    if (replied.isError === true) throw new Error(`the sandbox answered with an error: ${text}`)
    const jobs = JobsSchema.safeParse(JSON.parse(text))
    const output = jobs.success ? jobs.data.jobs[0]?.output : text
    if (output === undefined) throw new Error(`the sandbox answered with no finished job: ${text}`)
    const result = OutputSchema.parse(JSON.parse(output)).result
    const truncated = TruncatedSchema.safeParse(result)
    if (truncated.success) throw new Error(`the sandbox truncated the answer: ${truncated.data.reason}`)
    return result
  }

  function oneProgram(bodies: readonly (readonly string[])[]): string {
    const named = bodies.map((body, at) => [`async function readAt${String(at)}() {`, ...body, '}'].join('\n'))
    const awaited = bodies.map((_, at) => `await readAt${String(at)}()`).join(', ')
    return [...named, `return [${awaited}]`].join('\n')
  }

  async function readTogether(journey: Journey, bodies: readonly (readonly string[])[]): Promise<readonly unknown[]> {
    const answered = await runProgram({journey, program: oneProgram(bodies)})
    return z.array(z.unknown()).length(bodies.length).parse(answered)
  }

  function getBody(journey: Journey, design: string | readonly string[] = DESIGN): readonly string[] {
    const asked = {design, page: journey.page, region: {model: 'fom', key: FRAME}, document: null}
    return [
      `const got = await external_design_get(${JSON.stringify(asked)})`,
      'const read = got.intervals.flatMap((one) => one.hints)',
      'return {',
      '  design: got.design,',
      '  served: got.served,',
      '  measured: got.measured,',
      '  regions: got.regions.map((one) => one.region.key),',
      '  unanswered: got.unanswered,',
      '  pending: got.pending.map((ref) => ref.key),',
      '  unpaired: got.unpaired.map((ref) => ref.key),',
      '  overclaimed: got.overclaimed.map((row) => ({at: row.at.key, by: row.by.map((one) => one.frame.node)})),',
      '  unserved: got.unserved,',
      '  unreached: got.unreached,',
      '  unreadDesignSources: got.unread.map((one) => one.designSource),',
      "  radiusHints: read.filter((hint) => hint.kind === 'radius').length,",
      "  typeHints: read.filter((hint) => hint.kind === 'type').map((hint) => ({",
      '    design: hint.design.key,',
      '    states: hint.typeface === null ? null : hint.typeface.states.family,',
      '    asks: hint.typeface === null ? null : hint.typeface.asks.family,',
      '  })),',
      '  painted: read',
      "    .filter((hint) => hint.property === 'background-color')",
      '    .map((hint) => ({design: hint.design.key, target: hint.target.key, refused: hint.refused})),',
      '  places: got.places.map((place) => ({source: place.source, unread: place.unread})),',
      '}',
    ]
  }

  async function readGet(journey: Journey, design: string | readonly string[] = DESIGN) {
    const [got] = await readTogether(journey, [getBody(journey, design)])
    return GotSchema.parse(got)
  }

  function checkBody(journey: Journey, pin = false): readonly string[] {
    const asked = {region: {model: 'fom', key: FRAME}, page: journey.page, limit: EVERY_ROW, pin}
    return [
      `const checked = await external_design_check(${JSON.stringify(asked)})`,
      `const cards = ${JSON.stringify(CARDS)}`,
      'return {',
      '  measured: checked.measured,',
      "  declinedGaps: Object.fromEntries(checked.unexpressible.filter(one => one.kind === 'gap').map(one => [one.design.key, one.reason])),",
      '  evaluated: checked.intervals.map((one) => ({width: one.width, unevaluable: one.unevaluable})),',
      "  departures: checked.readings.filter((group) => group.cause.answer?.verdict !== 'honoured').map((group) => ({",
      '    kind: group.cause.kind,',
      '    keys: [...new Set(group.seen.map((departure) => departure.design.key))],',
      '    hint: group.seen[0].hint,',
      '    saw: group.seen[0].pixels.saw,',
      '    evidence: group.seen[0].pixels,',
      '    pictures: group.seen[0].pixels.pictures,',
      '  })),',
      '  pairing: checked.pairing.read,',
      '  pixelsPage: checked.pixels.page,',
      '  pixelsDesign: checked.pixels.design,',
      '  compared: checked.pixels.compared !== null,',
      '  cardPairs: checked.pixels.pairs.filter((pair) => cards.includes(pair.design.key)).length,',
      '  pictures: checked.pictures,',
      '  unpaired: checked.unpaired.map((ref) => ref.key),',
      '}',
    ]
  }

  const PairingSchema = z.looseObject({
    read: z.string().min(1),
    revision: z.string().min(1).optional(),
    from: z.string().min(1).optional(),
    moved: z.string().min(1).optional(),
    reason: z.string().min(1).optional(),
  })

  const RepairedSchema = z.looseObject({
    pairing: PairingSchema,
    departures: z.number().int().nonnegative(),
  })

  function pairingBody(journey: Journey, pin: boolean): readonly string[] {
    const asked = {region: {model: 'fom', key: FRAME}, page: journey.page, limit: EVERY_ROW, pin}
    return [
      `const checked = await external_design_check(${JSON.stringify(asked)})`,
      'return {pairing: checked.pairing, departures: checked.departures.length}',
    ]
  }

  async function readPairingBack(input: {readonly journey: Journey; readonly pin: boolean}) {
    const [repaired] = await readTogether(input.journey, [pairingBody(input.journey, input.pin)])
    return RepairedSchema.parse(repaired)
  }

  function edgesBody(
    journey: Journey,
    names: Record<string, unknown> = {route: journey.page.route},
  ): readonly string[] {
    const asked = {from: 'edges', ...names, limit: EVERY_ROW}
    return [
      `const edges = await external_design_query(${JSON.stringify(asked)})`,
      'return {',
      '  total: edges.total,',
      '  unpairedLeft: edges.results.filter((row) => row.rightKey === null).map((row) => row.leftKey),',
      '  emptyReasons: edges.results.filter((row) => row.state === "orphan" && ("reason" in row || row.reasonDetail === null)).map((row) => row.leftKey),',
      '  leftKeys: edges.results.map((row) => row.leftKey),',
      '  pagePerDesign: Object.fromEntries(edges.results.map((row) => [row.leftKey, row.rightKey])),',
      '}',
    ]
  }

  function componentsBody(): readonly string[] {
    return [
      'const catalog = await external_design_components({})',
      'return {components: catalog.components.length, total: catalog.total, unresolved: catalog.unresolved.length}',
    ]
  }

  function readCauses(input: {readonly checked: Checked; readonly kind: string}): Departed[] {
    return input.checked.departures.filter((group) => group.kind === input.kind)
  }

  function readDifference(group: Departed | undefined): string {
    const pictures = group?.pictures
    return pictures !== undefined && pictures.pictured === 'crops' ? pictures.difference : ''
  }

  async function differingPixels(input: {
    readonly held: Checked['pictures']
    readonly digest: string
  }): Promise<number> {
    if (input.held.held !== 'folder') throw new Error(`the store holds no pictures: ${input.held.reason}`)
    const response = await fetch(`/@fs${input.held.folder}/${input.digest}${input.held.suffix}`)
    if (!response.ok) throw new Error(`the difference picture ${input.digest} answered ${String(response.status)}`)
    const bitmap = await createImageBitmap(await response.blob())
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d')
    if (context === null) throw new Error('this browser gave the test no canvas to read the difference picture on')
    context.drawImage(bitmap, NOTHING, NOTHING)
    const {data} = context.getImageData(NOTHING, NOTHING, bitmap.width, bitmap.height)
    let marked = NOTHING
    for (let at = ALPHA_OF_A_PIXEL; at < data.length; at += BYTES_OF_A_PIXEL) {
      if (data[at] !== NOTHING) marked += 1
    }
    return marked
  }

  async function pictureSize(input: {
    readonly held: Checked['pictures']
    readonly digest: string
  }): Promise<{readonly width: number; readonly height: number}> {
    if (input.held.held !== 'folder') throw new Error(`the store holds no pictures: ${input.held.reason}`)
    const response = await fetch(`/@fs${input.held.folder}/${input.digest}${input.held.suffix}`)
    if (!response.ok) throw new Error(`the picture ${input.digest} answered ${String(response.status)}`)
    const bitmap = await createImageBitmap(await response.blob())
    return {width: bitmap.width, height: bitmap.height}
  }

  describe('a check names the document, pairing and picture independently', () => {
    const ShotSchema = z.object({
      seq: z.number().int(),
      revision: z.string(),
      digest: z.string(),
      producer: z.object({kind: z.string(), designSource: z.string()}),
    })

    const InspectedSchema = z.object({
      served: GotSchema.shape.served,
      pairing: z.string(),
      region: ShotSchema,
      crop: ShotSchema,
    })

    function inspectBody(journey: Journey): readonly string[] {
      const asked = {region: {model: 'fom', key: FRAME}, page: journey.page, limit: EVERY_ROW}
      const query = {from: 'assets', route: journey.page.route, limit: EVERY_ROW}
      return [
        `const checked = await external_design_check(${JSON.stringify(asked)})`,
        `const {results} = await external_design_query(${JSON.stringify(query)})`,
        'const design = key => results.find(row => row.role === "design" && row.picturedNode === key)',
        `return {served: checked.served, pairing: checked.pairing.read, region: design(null), crop: design("${BADGE}")}`,
      ]
    }

    async function inspectCheck(journey: Journey) {
      const [inspected] = await readTogether(journey, [inspectBody(journey)])
      return InspectedSchema.parse(inspected)
    }

    test.skip('a pairing settled from an older cached document keeps its own status', async ({createEngine}) => {
      const origin = await commands.openFigmaDesignSources()
      try {
        const journey = await openPricing({createEngine, build: buildCompletePricing, figma: {figmaApiUrl: origin}})
        expect((await readGet(journey)).served).toMatchObject([{read: 'fresh', readerStatus: 'current'}])
        const root = journey.engine.root.split(/[\\/]/u).at(-1)
        if (!root) throw new Error('no engine root')
        await commands.setOlderReader(root)
        const [stored, inspected] = await readTogether(journey, [getBody(journey), inspectBody(journey)])
        expect(GotSchema.parse(stored).served).toMatchObject([{read: 'stored', readerStatus: 'older'}])
        const checked = InspectedSchema.parse(inspected)
        expect(checked.served).toMatchObject([{read: 'stored', readerStatus: 'older'}])
        const query = {from: 'runs', route: journey.page.route, revision: checked.crop.revision}
        const program = `const {results} = await external_design_query(${JSON.stringify(query)}); return results[0].codeDirty`
        const dirty = z
          .boolean()
          .nullable()
          .parse(await runProgram({journey, program}))
        expect(checked.pairing).toBe(dirty ? 'unvouched' : 'stored')
      } finally {
        await commands.changeFigmaDesignSource({origin, mode: 'close'})
      }
    })

    test.skip('the REST API reads while it and the desktop server replace the same crop with identical and changed bytes', async ({
      createEngine,
    }) => {
      const origin = await commands.openFigmaDesignSources()
      try {
        const journey = await openPricing({
          createEngine,
          build: buildCompletePricing,
          figma: {
            figmaApiUrl: origin,
            figmaDesktopServer: true,
            figmaDesktopServerUrl: origin + '/desktop',
          },
        })
        const [, inspected] = await readTogether(journey, [getBody(journey), inspectBody(journey)])
        const rest = InspectedSchema.parse(inspected)
        const rendered = {kind: 'rendered', designSource: 'the Figma REST API'}
        expect(rest.served).toMatchObject([{designSource: 'the Figma REST API'}])
        expect(rest.crop.producer).toEqual(rendered)
        expect(rest.region.producer).toEqual(rendered)
        await commands.changeFigmaDesignSource({origin, mode: 'white'})
        const same = await inspectCheck(journey)
        const desktop = {kind: 'rendered', designSource: 'the Figma desktop server'}
        expect(same.crop).toEqual({...rest.crop, producer: desktop})
        expect(same.region).toEqual({...rest.region, producer: desktop})
        await commands.changeFigmaDesignSource({origin, mode: 'rest'})
        expect((await inspectCheck(journey)).crop).toEqual(rest.crop)
        await commands.changeFigmaDesignSource({origin, mode: 'clear'})
        const changed = await inspectCheck(journey)
        expect(changed.crop).toMatchObject({seq: rest.crop.seq, revision: rest.crop.revision, producer: desktop})
        expect(changed.crop.digest).not.toBe(rest.crop.digest)
      } finally {
        await commands.changeFigmaDesignSource({origin, mode: 'close'})
      }
    })
  })

  describe('a pricing page that matches the design it was built from', () => {
    test.skip('every tool answers from the fixture design source: the design is read, nothing is left pending, no departure is reported, and the store holds a paired edge for every design node the tools name', async ({
      createEngine,
    }) => {
      const journey = await openPricing({createEngine, build: buildCompletePricing})

      const query = {from: 'assets', route: journey.page.route, limit: EVERY_ROW}
      const assetsBody: readonly string[] = [
        `const {results} = await external_design_query(${JSON.stringify(query)})`,
        `return results.filter(row => row.picturedNode === null || row.picturedNode === "${BADGE}")`,
      ]
      const [gotten, inspected, assets] = await readTogether(journey, [
        getBody(journey),
        checkBody(journey),
        assetsBody,
      ])

      const got = GotSchema.parse(gotten)
      expect(got.served).toMatchObject([{designSource: FIXTURE_DESIGN_SOURCE, read: 'fresh'}])
      expect(got.design).toEqual({file: DESIGN_FILE, node: FRAME})
      expect(got.measured).not.toEqual([])
      expect(got.unanswered).toEqual([])
      expect(got.pending).toEqual([])
      expect(got.unpaired).toEqual([])
      expect(got.unserved).toEqual([])
      expect(got.unreadDesignSources.filter((designSource) => designSource !== FIXTURE_DESIGN_SOURCE)).toEqual([])
      expect(got.unreached).toEqual([{designSource: SOURCE_PAIRING, reason: expect.any(String)}])

      const checked = CheckedSchema.parse(inspected)
      expect(checked.evaluated).toEqual([{width: DESIGN_WIDTH, unevaluable: []}])
      expect(checked.departures).toEqual([])
      expect(checked.declinedGaps[BADGE]).toBeUndefined()
      expect(checked.declinedGaps[HEADER]).toBeUndefined()
      expect(checked.pairing).not.toBe('unpaired')
      expect(checked.pixelsDesign).toEqual(expect.any(String))
      expect(checked.pixelsPage).toEqual(expect.any(String))
      expect(await pictureSize({held: checked.pictures, digest: checked.pixelsDesign ?? ''})).toMatchObject({
        width: expect.any(Number),
      })
      expect((await pictureSize({held: checked.pictures, digest: checked.pixelsPage ?? ''})).width).toBeGreaterThan(
        NOTHING,
      )

      const page = {kind: 'page', implementation: 'snapdom'}
      const design = {kind: 'painted', designSource: FIXTURE_DESIGN_SOURCE}
      const difference = {
        kind: 'difference',
        implementation: 'pixelmatch',
        page: {digest: checked.pixelsPage, producer: page},
        design: {digest: checked.pixelsDesign, producer: design},
      }
      for (const picturedNode of [null, BADGE]) {
        expect(assets).toEqual(
          expect.arrayContaining([
            expect.objectContaining({picturedNode, role: 'page', producer: page}),
            expect.objectContaining({picturedNode, role: 'design', producer: design}),
            expect.objectContaining({picturedNode, role: 'difference', producer: difference}),
          ]),
        )
      }

      const [byRoute, byPage, byNeither, catalogued] = await readTogether(journey, [
        edgesBody(journey),
        edgesBody(journey, {page: journey.page}),
        edgesBody(journey, {}),
        componentsBody(),
      ])

      const edges = EdgesSchema.parse(byRoute)
      expect(edges.total).toBeGreaterThan(NOTHING)
      expect(edges.unpairedLeft).toEqual([])
      for (const key of [FRAME, BADGE, BADGE_TEXT, HEADLINE, ...CARDS]) expect(edges.leftKeys).toContain(key)

      expect(
        EdgesSchema.parse(byPage),
        'the edges of a route are read by the page reference the calls that pair it take, so an agent holding a tab and a route asks the question that says why a seat went the way it did without rewriting its arguments',
      ).toEqual(edges)

      expect(
        EdgesSchema.parse(byNeither),
        'and a call from inside that page names neither and reads the route that page is on',
      ).toEqual(edges)

      const catalog = CatalogSchema.parse(catalogued)
      expect(catalog.components).toBe(NOTHING)
      expect(catalog.total).toBe(NOTHING)
      expect(catalog.unresolved).toBe(NOTHING)

      const narrow = `https://www.figma.com/design/${DESIGN_FILE}/Pricing?node-id=2-1`
      const [gotBoth, checkedAgain] = await readTogether(journey, [
        getBody(journey, [DESIGN, narrow]),
        checkBody(journey, true),
      ])
      const both = GotSchema.parse(gotBoth)
      const again = CheckedSchema.parse(checkedAgain)
      expect(both.measured).toContain(DESIGN_WIDTH)
      expect(both.measured).toContain(NARROW_WIDTH)
      expect(
        both.overclaimed,
        'the two frames of this section are one design drawn at two widths, each governing a band the other does not, so an element both of them seat on is no contest between designs',
      ).toEqual([])
      expect(again.measured).toEqual(both.measured)
      expect(again.evaluated).toEqual(checked.evaluated)

      const [gotSingle, checkedPinned] = await readTogether(journey, [getBody(journey), checkBody(journey, true)])
      const single = GotSchema.parse(gotSingle)
      expect(single.regions).toEqual([FRAME])
      expect(single.measured).toEqual(again.measured)
      const pinned = CheckedSchema.parse(checkedPinned)
      expect(pinned.measured).toEqual(again.measured)
      expect(pinned.evaluated).toEqual(again.evaluated)
    })
  })

  describe('a pricing page built without the badge the design states', () => {
    test('the badge comes back unpaired under its own design key, the store keeps its row with no page node against it, and no departure is reported at it', async ({
      createEngine,
    }) => {
      const journey = await openPricing({createEngine, build: buildIncompletePricing})
      const [gotten, inspected, paired, catalogued] = await readTogether(journey, [
        getBody(journey),
        checkBody(journey),
        edgesBody(journey),
        componentsBody(),
      ])

      const got = GotSchema.parse(gotten)
      expect(got.served).toMatchObject([{designSource: FIXTURE_DESIGN_SOURCE}])
      expect(got.unpaired).toContain(BADGE)
      expect(got.unpaired).toContain(BADGE_TEXT)
      expect(got.unpaired).not.toContain(HEADLINE)

      const checked = CheckedSchema.parse(inspected)
      expect(checked.declinedGaps[HEADER]).toBe('fewer than two children are paired with the page')
      const atTheBadge = checked.departures.filter(
        (group) => group.keys.includes(BADGE) || group.keys.includes(BADGE_TEXT),
      )
      expect(atTheBadge).toEqual([])

      const edges = EdgesSchema.parse(paired)
      expect(edges.unpairedLeft).toContain(BADGE)
      expect(edges.emptyReasons).toEqual([])
      expect(edges.pagePerDesign[HEADLINE]).toEqual(expect.any(String))

      expect(CatalogSchema.parse(catalogued).total).toBe(NOTHING)
    })
  })

  describe('a pricing page whose cards are rounded where the design states no radius at all', () => {
    test('no radius cause is reported, because a radius hint is read only where the design states a radius and this one states none, so the 14px corners are left to the pictures: the gap is 14px against an unstated radius, never the 2px one MEASURED_TOLERANCES.lengthPx swallows', async ({
      createEngine,
    }) => {
      const journey = await openPricing({createEngine, build: buildRadiusPricing})
      const [gotten, inspected, paired, catalogued] = await readTogether(journey, [
        getBody(journey),
        checkBody(journey),
        edgesBody(journey),
        componentsBody(),
      ])

      const got = GotSchema.parse(gotten)
      expect(got.served).toMatchObject([{designSource: FIXTURE_DESIGN_SOURCE}])
      expect(got.unpaired).toEqual([])
      expect(got.radiusHints).toBe(NOTHING)

      const checked = CheckedSchema.parse(inspected)
      expect(readCauses({checked, kind: 'radius'})).toEqual([])
      expect(checked.compared).toBe(true)
      expect(checked.pixelsDesign).toEqual(expect.any(String))
      expect((await pictureSize({held: checked.pictures, digest: checked.pixelsDesign ?? ''})).height).toBeGreaterThan(
        NOTHING,
      )
      expect(checked.cardPairs).toBeGreaterThan(NOTHING)
      expect(EdgesSchema.parse(paired).unpairedLeft).toEqual([])
      expect(CatalogSchema.parse(catalogued).total).toBe(NOTHING)
    })
  })

  describe('a pricing page whose badge is rounded off the radius the design states for it', () => {
    test('one radius cause is reported, at the badge and nowhere else in the region, naming the token the project has for the radius the design states, and the pixel channel says the difference it weighed there was not told from chance rather than that it looked and found nothing, over a weighed count asserted only as the badge outside its own text, because how many columns a crop at a fractional box reaches is for the renderer to decide and not for the design', async ({
      createEngine,
    }) => {
      const journey = await openPricing({createEngine, build: buildCornerPricing})
      const [gotten, inspected, paired, catalogued] = await readTogether(journey, [
        getBody(journey),
        checkBody(journey),
        edgesBody(journey),
        componentsBody(),
      ])

      const got = GotSchema.parse(gotten)
      expect(got.served).toMatchObject([{designSource: FIXTURE_DESIGN_SOURCE}])
      expect(got.unpaired).toEqual([])
      expect(got.radiusHints).toBe(ONE_CAUSE)

      const checked = CheckedSchema.parse(inspected)
      const rounded = readCauses({checked, kind: 'radius'})
      expect(rounded).toHaveLength(ONE_CAUSE)
      expect(rounded[0]?.keys).toEqual([BADGE])
      expect(rounded[0]?.hint).toMatchObject({
        kind: 'radius',
        corners: {token: BADGE_RADIUS, as: `var(${BADGE_RADIUS})`},
      })
      expect(checked.departures).toEqual(rounded)
      expect(rounded[0]?.hint).not.toHaveProperty('discriminates')
      expect(rounded[0]?.evidence).toMatchObject({saw: 'undistinguished', differing: BADGE_CORNERS_DIFFER})
      const weighed = WeighedSchema.parse(rounded[0]?.evidence)
      expect(weighed.pixels).toBeGreaterThanOrEqual(BADGE_OUTSIDE_ITS_TEXT)
      expect(weighed.pixels).toBeLessThanOrEqual(BADGE_WHOLE)
      expect(rounded[0]?.pictures).toMatchObject({pictured: 'crops', alike: false})
      expect(await differingPixels({held: checked.pictures, digest: readDifference(rounded[0])})).toBeGreaterThan(
        NOTHING,
      )

      expect(EdgesSchema.parse(paired).pagePerDesign[BADGE]).toEqual(expect.any(String))
      expect(CatalogSchema.parse(catalogued).total).toBe(NOTHING)
    })
  })

  describe('a pricing page whose headline is set in another typeface', () => {
    test('one type cause is reported, at the headline and nowhere else, naming the face the design states and the face the page renders, and the pixel channel says it was blinded at that node rather than that it saw nothing', async ({
      createEngine,
    }) => {
      const journey = await openPricing({createEngine, build: buildTypePricing})
      const [gotten, inspected, paired, catalogued] = await readTogether(journey, [
        getBody(journey),
        checkBody(journey),
        edgesBody(journey),
        componentsBody(),
      ])

      const got = GotSchema.parse(gotten)
      expect(got.served).toMatchObject([{designSource: FIXTURE_DESIGN_SOURCE}])
      expect(got.typeHints).toEqual([{design: HEADLINE, states: DESIGN_FACE, asks: PAGE_FACE}])

      const checked = CheckedSchema.parse(inspected)
      const typed = readCauses({checked, kind: 'type'})
      expect(typed).toHaveLength(1)
      expect(typed[0]?.keys).toEqual([HEADLINE])
      expect(typed[0]?.hint).toMatchObject({
        kind: 'type',
        typeface: {states: {family: DESIGN_FACE}, asks: {renders: 'family', family: PAGE_FACE}},
      })
      expect(typed[0]?.pictures).toMatchObject({pictured: 'crops', alike: false})
      expect(await differingPixels({held: checked.pictures, digest: readDifference(typed[0])})).toBe(NOTHING)
      expect(typed[0]?.saw).toBe('excluded')
      expect(typed[0]?.evidence).toMatchObject({saw: 'excluded', excluded: 32832, pixels: 0})
      expect(EdgesSchema.parse(paired).pagePerDesign[HEADLINE]).toEqual(expect.any(String))
      expect(CatalogSchema.parse(catalogued).total).toBe(NOTHING)
    })
  })

  describe('a pricing page whose badge is filled with another colour', () => {
    test('one cause is reported at the badge and nowhere else, naming the colour the design states beside the colour the page renders, the page names no source for it, and its pictures carry a difference image that is not an empty mask', async ({
      createEngine,
    }) => {
      const journey = await openPricing({createEngine, build: buildColourPricing})
      const [gotten, inspected, paired, catalogued] = await readTogether(journey, [
        getBody(journey),
        checkBody(journey),
        edgesBody(journey),
        componentsBody(),
      ])

      const got = GotSchema.parse(gotten)
      expect(got.served).toMatchObject([{designSource: FIXTURE_DESIGN_SOURCE}])
      expect(got.places.filter((place) => place.source !== null)).toEqual([])
      expect(got.places.filter((place) => place.unread === null)).toEqual([])
      expect(got.painted).toHaveLength(1)
      expect(got.painted[0]?.design).toBe(BADGE)
      expect(got.painted[0]?.refused.states).toBe(DESIGN_FILL)
      expect(got.painted[0]?.refused.renders).toBe(PAGE_FILL)

      const checked = CheckedSchema.parse(inspected)
      const atTheBadge = checked.departures.filter((group) => group.keys.includes(BADGE))
      expect(atTheBadge).toHaveLength(1)
      expect(atTheBadge[0]?.keys).toEqual([BADGE])
      expect(atTheBadge[0]?.hint).toMatchObject({kind: 'escape', property: 'background-color'})
      expect(atTheBadge[0]?.hint.refused?.states).toBe(DESIGN_FILL)
      expect(atTheBadge[0]?.hint.refused?.renders).toBe(PAGE_FILL)
      expect(atTheBadge[0]?.saw).toBe('differences')
      expect(atTheBadge[0]?.pictures).toMatchObject({pictured: 'crops', alike: false})
      expect(await differingPixels({held: checked.pictures, digest: readDifference(atTheBadge[0])})).toBeGreaterThan(
        NOTHING,
      )

      expect(EdgesSchema.parse(paired).pagePerDesign[BADGE]).toEqual(expect.any(String))
      expect(CatalogSchema.parse(catalogued).total).toBe(NOTHING)
    })
  })

  describe('a page that loses a node the pairing it is checked through named', () => {
    function dropFromThePage(selector: string): void {
      const element = document.querySelector(selector)
      if (element === null) throw new Error(`the page renders no ${selector} to drop`)
      element.remove()
    }

    test.skip('the check repairs the pairing it finds stale and says so, naming the revision it replaced and what had moved, and a pinned call refuses instead and leaves that pairing standing for the next call to repair', async ({
      createEngine,
    }) => {
      const journey = await openPricing({createEngine, build: buildCompletePricing})
      const [gotten, stood] = await readTogether(journey, [getBody(journey), pairingBody(journey, false)])
      expect(GotSchema.parse(gotten).unpaired).not.toContain(BADGE)

      const before = RepairedSchema.parse(stood)
      expect(['stored', 'unvouched']).toContain(before.pairing.read)
      const settled = z.string().parse(before.pairing.revision)

      dropFromThePage('.dx-badge')
      const repaired = await readPairingBack({journey, pin: false})
      expect(repaired.pairing).toMatchObject({read: 'repaired', from: settled, moved: 'keys'})
      expect(repaired.pairing.revision).not.toBe(settled)
      const remade = z.string().parse(repaired.pairing.revision)

      dropFromThePage('.dx-headline')
      const [refused, repairedAgain] = await readTogether(journey, [
        pairingBody(journey, true),
        pairingBody(journey, false),
      ])
      const pinned = RepairedSchema.parse(refused)
      expect(pinned.pairing).toMatchObject({read: 'unpaired'})
      expect(z.string().parse(pinned.pairing.reason)).toContain('pin')

      const after = RepairedSchema.parse(repairedAgain)
      expect(after.pairing).toMatchObject({read: 'repaired', from: remade})
    })
  })

  describe('a page built after it was paired with nothing on it', () => {
    test('the first check after the region is built repairs the pairing that seated nothing and says the page renders nodes that run never saw, rather than reading the empty pairing back', async ({
      createEngine,
    }) => {
      const journey = await openPricing({createEngine, build: buildUnbuiltPricing})

      const empty = await readGet(journey)
      expect(
        empty.unreached.map((one) => one.reason),
        'the route renders its own frame and nothing of the section, so the page side holds no node to pair the design against and the pairing this call settles seats nothing at all',
      ).toContain(NOTHING_BEYOND_THE_ROOT)
      expect(
        empty.unpaired,
        'what a page with no node under its root refuses is what the solve could write a standing for',
      ).toEqual(expect.arrayContaining([...AMONG_THE_REFUSED_ON_AN_UNBUILT_PAGE]))
      expect(
        empty.unpaired,
        'and the region is among them, because a page with no node under its root has nothing for any design node to seat on and the region is a node of its own design like the rest',
      ).toContain(FRAME)
      expect(
        empty.unpaired,
        'a read of a route this plugin has read nothing of carries the refusals whole, and this design states this many of them, so a count that moves is a fixture edit to re-pin rather than one for the suite to absorb',
      ).toHaveLength(REFUSED_ON_AN_UNBUILT_PAGE)

      buildCompletePricing()

      const [repaired, read] = await readTogether(journey, [pairingBody(journey, false), checkBody(journey)])
      const built = RepairedSchema.parse(repaired)
      expect(
        built.pairing,
        'the pairing seated nothing, so it has no pair the page could have moved under and the page it was settled against is what the check compares: it renders nodes that run never saw, so the check pairs the region again itself',
      ).toMatchObject({read: 'repaired', moved: 'unseen'})
      expect(built.pairing.revision).not.toBe(z.string().parse(built.pairing.from))

      const seated = CheckedSchema.parse(read)
      expect(
        seated.unpaired,
        'the pairing the repair made is read back as it stands, and it seats the region that the pairing settled against the unbuilt route never had a page node for',
      ).not.toContain(FRAME)
      expect(['stored', 'unvouched']).toContain(seated.pairing)
    })
  })
})
