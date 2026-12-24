import {describe, expect} from 'vitest'
import {z} from 'zod'
import {test, type EngineFixtures} from '@conciv/backend-test-utils'
import viewport from '@conciv/plugin-viewport/plugin-experimental'
import {renderTestApp} from '@internal/frontend-test-utils/app'
import {pageTestPlugin} from '@internal/plugin-page/test-utils'
import designExperimental from '../../src/plugin-experimental.js'
import {buildColourPricing} from './scenarios/pricing-colour.js'
import {buildCompletePricing} from './scenarios/pricing-complete.js'
import {buildIncompletePricing} from './scenarios/pricing-incomplete.js'
import {buildRadiusPricing} from './scenarios/pricing-radius.js'
import {buildTypePricing} from './scenarios/pricing-type.js'

describe('the design tools are asked about a pricing page a browser renders', () => {
  const DESIGN_SOURCE = '@conciv/plugin-design-experimental/test/figma-fixture-source'
  const FIXTURE_DOOR = 'the recorded Figma fixture'
  const DESIGN = 'https://www.figma.com/design/pricing/Pricing-390?node-id=1-8'
  const FRAME = '1:8'
  const BADGE = '1:10'
  const BADGE_TEXT = 'I1:10;1:3'
  const HEADLINE = '1:12'
  const CARDS: readonly string[] = ['1:14', '1:53', '1:96']
  const EVERY_ROW = 1000
  const NOTHING = 0
  const ALPHA_OF_A_PIXEL = 3
  const BYTES_OF_A_PIXEL = 4
  const DESIGN_FILL = '#f7f7f7'
  const PAGE_FILL = 'rgb(199, 224, 255)'
  const DESIGN_FACE = 'Inter'
  const PAGE_FACE = 'Georgia'

  const RefSchema = z.object({model: z.string().min(1), key: z.string().min(1)})

  const PicturedSchema = z.discriminatedUnion('pictured', [
    z.looseObject({pictured: z.literal('crops'), difference: z.string().min(1), alike: z.boolean()}),
    z.looseObject({pictured: z.literal('sides'), reason: z.string().min(1)}),
    z.looseObject({pictured: z.literal('unread'), reason: z.string().min(1)}),
  ])

  const HintSchema = z.looseObject({kind: z.string().min(1), why: z.string().optional()})

  const DoorSchema = z.looseObject({door: z.string().min(1), reason: z.string().min(1)})

  const GotSchema = z.looseObject({
    design: z.object({file: z.string().min(1), node: z.string().min(1)}),
    served: z.looseObject({door: z.string().min(1), read: z.string().min(1)}).nullable(),
    finished: z.boolean(),
    pending: z.array(RefSchema),
    unpaired: z.array(RefSchema),
    unserved: z.array(z.looseObject({width: z.number(), reason: z.string().min(1)})),
    unreached: z.array(DoorSchema),
    unread: z.array(DoorSchema),
    hints: z.array(HintSchema),
    places: z.array(z.looseObject({source: z.unknown(), unread: z.string().nullable()})),
  })

  const DepartureSchema = z.looseObject({
    design: RefSchema,
    hint: HintSchema,
    pixels: z.looseObject({saw: z.string().min(1), pictures: PicturedSchema}),
  })

  const CheckedSchema = z.looseObject({
    departures: z.array(
      z.looseObject({cause: z.looseObject({kind: z.string().min(1)}), seen: z.array(DepartureSchema)}),
    ),
    pairing: z.looseObject({read: z.string().min(1)}),
    pixels: z.looseObject({
      page: z.string().nullable(),
      design: z.string().nullable(),
      compared: z.unknown(),
      pairs: z.array(z.looseObject({design: RefSchema, pictures: PicturedSchema})),
      unread: z.array(z.looseObject({reason: z.string().min(1)})),
    }),
    pictures: z.discriminatedUnion('held', [
      z.looseObject({held: z.literal('folder'), folder: z.string().min(1), suffix: z.string().min(1)}),
      z.looseObject({held: z.literal('unread'), reason: z.string().min(1)}),
    ]),
    unpaired: z.array(RefSchema),
  })

  const EdgesSchema = z.looseObject({
    results: z.array(z.looseObject({leftKey: z.string().min(1), rightKey: z.string().min(1).nullable()})),
    total: z.number().int().nonnegative(),
  })

  const CatalogSchema = z.looseObject({
    components: z.array(z.unknown()),
    total: z.number().int().nonnegative(),
    unresolved: z.array(z.unknown()),
  })

  const TabOpenedSchema = z.object({
    tabId: z.string().min(1),
    tab: z.object({id: z.string().min(1), url: z.string().min(1)}),
  })

  type Checked = z.infer<typeof CheckedSchema>

  type Departed = Checked['departures'][number]

  type Seen = z.infer<typeof DepartureSchema>

  type Journey = {
    readonly engine: Awaited<ReturnType<EngineFixtures['createEngine']>>
    readonly page: {readonly tab: string; readonly route: string}
  }

  async function openPricing(input: {
    readonly createEngine: EngineFixtures['createEngine']
    readonly build: () => HTMLElement
  }): Promise<Journey> {
    const engine = await input.createEngine(
      {
        plugins: [
          ['@conciv/plugin-design-experimental', {designSource: DESIGN_SOURCE}],
          '@conciv/plugin-viewport',
          '@internal/plugin-page',
        ],
      },
      {},
    )
    const opened = await engine.event('tab.opened')
    input.build()
    await renderTestApp({
      engine,
      plugins: [
        pageTestPlugin,
        {id: 'viewport', plugin: viewport},
        {id: 'design-experimental', plugin: designExperimental},
      ],
      initialEntries: [`/panel/${engine.session.id}?open=true`],
    })
    const arrived = TabOpenedSchema.parse((await opened.arrived).data)
    const route = URL.parse(arrived.tab.url)?.pathname ?? arrived.tab.url
    return {engine, page: {tab: arrived.tabId, route}}
  }

  async function readGet(journey: Journey) {
    const answer = await journey.engine.session
      .tool('design_get')
      .call({design: DESIGN, page: journey.page, region: {model: 'fom', key: FRAME}, document: null, reread: null})
    return GotSchema.parse(answer)
  }

  async function readCheck(journey: Journey) {
    const answer = await journey.engine.session
      .tool('design_check')
      .call({region: {model: 'fom', key: FRAME}, page: journey.page})
    return CheckedSchema.parse(answer)
  }

  async function readEdges(journey: Journey) {
    const answer = await journey.engine.session
      .tool('design_query')
      .call({from: 'edges', route: journey.page.route, limit: EVERY_ROW})
    return EdgesSchema.parse(answer)
  }

  async function readComponents(journey: Journey) {
    return CatalogSchema.parse(await journey.engine.session.tool('design_components').call({}))
  }

  function readCauses(input: {readonly checked: Checked; readonly kind: string}): Departed[] {
    return input.checked.departures.filter((group) => group.cause.kind === input.kind)
  }

  function readDesignKeys(group: Departed | undefined): readonly string[] {
    return [...new Set((group?.seen ?? []).map((departure) => departure.design.key))]
  }

  function readDifference(departure: Seen | undefined): string {
    const pictures = departure?.pixels.pictures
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

  describe('a pricing page that matches the design it was built from', () => {
    test('every tool answers from the fixture door: the design is read, nothing is left pending, no departure is reported, and the store holds a paired edge for every design node the tools name', async ({
      createEngine,
    }) => {
      const journey = await openPricing({createEngine, build: buildCompletePricing})

      const got = await readGet(journey)
      expect(got.served).toMatchObject({door: FIXTURE_DOOR, read: 'fresh'})
      expect(got.design).toEqual({file: 'pricing', node: FRAME})
      expect(got.finished).toBe(true)
      expect(got.pending).toEqual([])
      expect(got.unpaired).toEqual([])
      expect(got.unserved).toEqual([])
      expect(got.unread.filter((unread) => unread.door !== FIXTURE_DOOR)).toEqual([])
      expect(got.unreached.filter((unreached) => unreached.door !== FIXTURE_DOOR)).toEqual([])

      const checked = await readCheck(journey)
      expect(checked.departures).toEqual([])
      expect(checked.pairing.read).not.toBe('unpaired')
      expect(checked.pixels.design).toEqual(expect.any(String))
      expect(checked.pixels.page).toEqual(expect.any(String))

      const edges = await readEdges(journey)
      expect(edges.total).toBeGreaterThan(NOTHING)
      expect(edges.results.filter((row) => row.rightKey === null)).toEqual([])
      const paired = edges.results.map((row) => row.leftKey)
      for (const key of [FRAME, BADGE, BADGE_TEXT, HEADLINE, ...CARDS]) expect(paired).toContain(key)

      const catalog = await readComponents(journey)
      expect(catalog.components).toEqual([])
      expect(catalog.total).toBe(NOTHING)
      expect(catalog.unresolved).toEqual([])
    })
  })

  describe('a pricing page built without the badge the design states', () => {
    test('the badge comes back unpaired under its own design key, the store keeps its row with no page node against it, and no departure is reported at it', async ({
      createEngine,
    }) => {
      const journey = await openPricing({createEngine, build: buildIncompletePricing})

      const got = await readGet(journey)
      expect(got.served).toMatchObject({door: FIXTURE_DOOR})
      const unpaired = got.unpaired.map((ref) => ref.key)
      expect(unpaired).toContain(BADGE)
      expect(unpaired).toContain(BADGE_TEXT)
      expect(unpaired).not.toContain(HEADLINE)

      const checked = await readCheck(journey)
      const atTheBadge = checked.departures
        .flatMap((group) => group.seen)
        .filter((departure) => departure.design.key === BADGE || departure.design.key === BADGE_TEXT)
      expect(atTheBadge).toEqual([])

      const edges = await readEdges(journey)
      expect(edges.results.find((row) => row.leftKey === BADGE)).toMatchObject({rightKey: null})
      expect(edges.results.find((row) => row.leftKey === HEADLINE)?.rightKey).toEqual(expect.any(String))

      const catalog = await readComponents(journey)
      expect(catalog.total).toBe(NOTHING)
    })
  })

  describe('a pricing page whose cards are rounded where the design states no radius at all', () => {
    test('no radius cause is reported, because a radius hint is read only where the design states a radius and this one states none, so the 14px corners are left to the pictures: the gap is 14px against an unstated radius, never the 2px one MEASURED_TOLERANCES.lengthPx swallows', async ({
      createEngine,
    }) => {
      const journey = await openPricing({createEngine, build: buildRadiusPricing})

      const got = await readGet(journey)
      expect(got.served).toMatchObject({door: FIXTURE_DOOR})
      expect(got.unpaired).toEqual([])
      expect(got.hints.filter((hint) => hint.kind === 'radius')).toEqual([])

      const checked = await readCheck(journey)
      expect(readCauses({checked, kind: 'radius'})).toEqual([])
      expect(checked.pixels.compared).not.toBeNull()
      expect(checked.pixels.design).toEqual(expect.any(String))
      expect(checked.pixels.pairs.filter((pair) => CARDS.includes(pair.design.key)).length).toBeGreaterThan(NOTHING)

      const edges = await readEdges(journey)
      expect(edges.results.filter((row) => row.rightKey === null)).toEqual([])

      const catalog = await readComponents(journey)
      expect(catalog.total).toBe(NOTHING)
    })
  })

  describe('a pricing page whose headline is set in another typeface', () => {
    test('one type cause is reported, at the headline and nowhere else, naming the face the design states and the face the page renders, and its pictures carry a difference image that is not an empty mask', async ({
      createEngine,
    }) => {
      const journey = await openPricing({createEngine, build: buildTypePricing})

      const got = await readGet(journey)
      expect(got.served).toMatchObject({door: FIXTURE_DOOR})

      const checked = await readCheck(journey)
      const typed = readCauses({checked, kind: 'type'})
      expect(typed).toHaveLength(1)
      expect(readDesignKeys(typed[0])).toEqual([HEADLINE])
      const departure = typed[0]?.seen[0]
      expect(departure?.hint).toMatchObject({
        kind: 'type',
        typeface: {states: {family: DESIGN_FACE}, asks: {renders: 'family', family: PAGE_FACE}},
      })
      expect(departure?.pixels.saw).toBe('differences')
      expect(departure?.pixels.pictures).toMatchObject({pictured: 'crops', alike: false})
      expect(await differingPixels({held: checked.pictures, digest: readDifference(departure)})).toBeGreaterThan(
        NOTHING,
      )

      const edges = await readEdges(journey)
      expect(edges.results.find((row) => row.leftKey === HEADLINE)?.rightKey).toEqual(expect.any(String))

      const catalog = await readComponents(journey)
      expect(catalog.total).toBe(NOTHING)
    })
  })

  describe('a pricing page whose badge is filled with another colour', () => {
    test('one cause is reported at the badge and nowhere else, naming the colour the design states beside the colour the page renders, the page names no source for it, and its pictures carry a difference image that is not an empty mask', async ({
      createEngine,
    }) => {
      const journey = await openPricing({createEngine, build: buildColourPricing})

      const got = await readGet(journey)
      expect(got.served).toMatchObject({door: FIXTURE_DOOR})
      expect(got.places.filter((place) => place.source !== null)).toEqual([])
      expect(got.places.filter((place) => place.unread === null)).toEqual([])

      const checked = await readCheck(journey)
      const atTheBadge = checked.departures.filter((group) => readDesignKeys(group).includes(BADGE))
      expect(atTheBadge).toHaveLength(1)
      expect(readDesignKeys(atTheBadge[0])).toEqual([BADGE])
      const departure = atTheBadge[0]?.seen[0]
      expect(departure?.hint).toMatchObject({kind: 'escape', property: 'background-color'})
      expect(departure?.hint.why ?? '').toContain(DESIGN_FILL)
      expect(departure?.hint.why ?? '').toContain(PAGE_FILL)
      expect(departure?.pixels.saw).toBe('differences')
      expect(departure?.pixels.pictures).toMatchObject({pictured: 'crops', alike: false})
      expect(await differingPixels({held: checked.pictures, digest: readDifference(departure)})).toBeGreaterThan(
        NOTHING,
      )

      const edges = await readEdges(journey)
      expect(edges.results.find((row) => row.leftKey === BADGE)?.rightKey).toEqual(expect.any(String))

      const catalog = await readComponents(journey)
      expect(catalog.total).toBe(NOTHING)
    })
  })
})
