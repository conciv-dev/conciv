import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {Tree} from '../../src/model/tree.js'
import type {FomNode} from '../../src/model/nodes.js'
import {readDrawnRows} from '../../src/tools/drawn.js'
import {designErrors} from '../../src/errors/errors.js'
import type {ImageFormat} from '../../src/model/image.js'
import type {FigmaApi} from '../../src/figma/figma-api.js'
import type {ImageStore} from '../../src/services/images.js'
import type {Component, RankedCatalog} from '../../src/model/component.js'

describe('the assets a design draws', () => {
  const DESIGN = {file: 'OeGlUQ32uOTCQS1uxqMzTL', node: '2652:2628'}

  const MARKUP = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><path d="M0 0h40v40H0z"/></svg>'

  const A_FILL_THE_FILE_HOLDS = 'abc123ref'

  const A_FILL_THE_FILE_DOES_NOT_HOLD = 'gone999'

  const FILL_URL = 'https://figma-alpha-api.s3.us-west-2.amazonaws.com/images/abc123ref'

  const BOX = {x: 0, y: 0, w: 40, h: 40}

  const UNTYPED = {
    family: null,
    weight: null,
    size: null,
    lineHeight: null,
    letterSpacing: null,
    style: null,
    postScript: null,
    capHeight: null,
    baseline: null,
    italic: null,
  }

  const node = (input: {
    readonly key: string
    readonly kind: FomNode['kind']
    readonly name?: string
    readonly text?: string
    readonly imageRef?: string
    readonly box?: FomNode['box']
    readonly ink?: FomNode['ink']
    readonly children?: readonly FomNode[]
  }): FomNode => ({
    key: input.key,
    fingerprint: null,
    name: input.name ?? input.key,
    kind: input.kind,
    box: input.box ?? BOX,
    ink: input.ink === undefined ? (input.box ?? BOX) : input.ink,
    clips: null,
    radius: null,
    text: input.text === undefined ? null : {content: input.text, typography: UNTYPED, case: 'original', align: null},
    fills: input.imageRef === undefined ? [] : [{layer: 'image', source: input.imageRef, fit: 'cover', repeat: false}],
    stroke: null,
    effects: [],
    opacity: null,
    autoLayout: null,
    reflow: null,
    sizing: null,
    constraints: null,
    variables: {},
    variants: {},
    children: input.children ?? [],
  })

  const drawIcon = (key: string, name: string) =>
    node({key, kind: 'instance', name, children: [node({key: `I${key};2425:1152`, kind: 'vector', name: 'Vector'})]})

  const wand = drawIcon('2652:2497', 'wand-sparkles')

  const separator = node({key: '2594:13070', kind: 'vector', name: 'Line 15'})

  const label = node({key: '2652:2498', kind: 'text', name: 'Creativity', text: 'Creativity'})

  const held = node({key: '2594:13200', kind: 'image', name: 'Hero shot', imageRef: A_FILL_THE_FILE_HOLDS})

  const missing = node({key: '2594:13201', kind: 'image', name: 'Missing art', imageRef: A_FILL_THE_FILE_DOES_NOT_HOLD})

  const GLOW_BOX = {x: 0, y: 98, w: 1152, h: 322}

  const GLOW_BLEED = 300

  const GLOW_INK = {
    x: GLOW_BOX.x - GLOW_BLEED,
    y: GLOW_BOX.y - GLOW_BLEED,
    w: GLOW_BOX.w + GLOW_BLEED * 2,
    h: GLOW_BOX.h + GLOW_BLEED * 2,
  }

  const GLOW_MARKUP = `<svg viewBox="0 0 ${String(GLOW_INK.w)} ${String(GLOW_INK.h)}" xmlns="http://www.w3.org/2000/svg"><g filter="url(#blur)"><rect x="${String(GLOW_BLEED)}" y="${String(GLOW_BLEED)}" width="${String(GLOW_BOX.w)}" height="${String(GLOW_BOX.h)}" fill="url(#grad)"/></g><defs><filter id="blur"><feGaussianBlur stdDeviation="150"/></filter></defs></svg>`

  const glow = node({key: '2662:2035', kind: 'vector', name: 'Rectangle 1896', box: GLOW_BOX, ink: GLOW_INK})

  const frame = node({
    key: DESIGN.node,
    kind: 'frame',
    name: 'About us',
    children: [wand, label, separator, held, missing],
  })

  const glowingFrame = node({key: DESIGN.node, kind: 'frame', name: 'About us', children: [label, glow]})

  const everyNode = (one: FomNode): readonly FomNode[] => [one, ...one.children.flatMap(everyNode)]

  const readTree = (root: FomNode): Tree<FomNode> => ({
    root,
    byKey: Object.fromEntries(everyNode(root).map((one) => [one.key, one])),
  })

  const glowing = readTree(glowingFrame)

  const tree = readTree(frame)

  const unasked = (call: string) => Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: `${call} was not asked`}))

  const api: FigmaApi = {
    svg: () => Effect.succeed(MARKUP),
    fills: () => Effect.succeed({[A_FILL_THE_FILE_HOLDS]: FILL_URL}),
    image: () => unasked('the png render'),
    nodes: () => unasked('the nodes call'),
    variables: () => unasked('the variables call'),
    version: () => unasked('the version call'),
  }

  const STORE_FOLDER = '/store/images'

  type Drawing = {readonly node: string; readonly format: ImageFormat; readonly bytes: number}

  const picturesKeeping = (drawings: Drawing[]): ImageStore => ({
    keepDrawing: (input) => {
      drawings.push({node: input.design.node, format: input.format, bytes: input.bytes.length})
      return Effect.succeed({opens: 'file', path: `${STORE_FOLDER}/${input.design.node}.${input.format}`})
    },
    keep: () => unasked('a picture of a run'),
    keepOnly: () => unasked('the roles to keep'),
    sweep: () => unasked('the sweep'),
    bytes: () => unasked('the bytes of a digest'),
    where: unasked('the folder the pictures are in'),
  })

  const kit = (name: string): Component => ({
    standing: 'in-use',
    name,
    role: null,
    tier: 'kit',
    specifier: 'lucide-react',
    pkg: 'lucide-react',
    version: null,
    file: null,
    exported: name,
    unresolved: null,
    importLine: `import {${name}} from 'lucide-react'`,
    why: null,
    props: [],
    imports: 1,
    renders: 0,
    rank: {score: 0, usedBy: 0, routes: null},
    mark: null,
  })

  const catalog: RankedCatalog = {
    components: [kit('WandSparkles'), kit('Zap')],
    available: [],
    rest: 0,
    total: 2,
    unresolved: [],
    ranking: {
      damping: 0.85,
      epsilon: 0.000001,
      iterations: 100,
      renderWeight: 1,
      importWeight: 0.25,
      repeatedRenders: 'once',
    },
    seeds: {mode: 'uniform', source: null, routes: [], unseeded: null},
  }

  it('answers one row per asset, names the project component whose name is the same name, and says why an asset it could not get is missing', async () => {
    const drawings: Drawing[] = []
    const rows = await Effect.runPromise(
      readDrawnRows({
        tree,
        design: DESIGN,
        api,
        pictures: picturesKeeping(drawings),
        catalog,
        available: () => Effect.succeed([]),
      }),
    )

    expect(rows.map((row) => row.name)).toStrictEqual(['wand-sparkles', 'Line 15', 'Hero shot', 'Missing art'])
    expect(rows.map((row) => row.key)).not.toContain(`I${wand.key};2425:1152`)

    expect(rows[0]).toMatchObject({
      key: wand.key,
      kind: 'instance',
      draws: 'vector',
      obtains: {obtains: 'svg', svg: MARKUP},
      local: {names: 'component', matched: 'name', name: 'WandSparkles'},
    })
    expect(rows[0]?.local?.importLine).toBe("import {WandSparkles} from 'lucide-react'")

    expect(rows[1]).toMatchObject({name: 'Line 15', obtains: {obtains: 'svg'}, local: null})
    expect(
      rows[0]?.obtains.obtains === 'svg' && rows[0].obtains.drawsIn,
      'an export states the box its own markup draws in, so a caller never has to read the markup to find out whether it matches the box of the node',
    ).toStrictEqual({x: 0, y: 0, w: 40, h: 40})

    expect(rows[2]).toMatchObject({draws: 'image', obtains: {obtains: 'url', url: FILL_URL}})

    expect(rows[3]?.obtains.obtains).toBe('unobtained')
    expect(rows[3]?.obtains).toMatchObject({
      reason: expect.stringContaining('no such reference'),
      call: '/v1/files/:key/images',
    })
    expect(drawings, 'an export that fits in a row is inlined and nothing is written').toStrictEqual([])
  })

  it('keeps an export too long to inline as bytes under the picture store and names the file it wrote, so a caller can read the whole asset', async () => {
    const photograph = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><image href="data:image/png;base64,${'A'.repeat(5000)}"/></svg>`
    const drawings: Drawing[] = []

    const rows = await Effect.runPromise(
      readDrawnRows({
        tree,
        design: DESIGN,
        api: {...api, svg: () => Effect.succeed(photograph)},
        pictures: picturesKeeping(drawings),
        catalog,
        available: () => Effect.succeed([]),
      }),
    )

    expect(rows[0]?.obtains).toStrictEqual({
      obtains: 'file',
      opens: {opens: 'file', path: `${STORE_FOLDER}/${wand.key}.svg`},
      bytes: photograph.length,
      drawsIn: {x: 0, y: 0, w: 40, h: 40},
      reason: expect.stringContaining('4096 bytes'),
      designSource: 'the Figma REST API',
      call: '/v1/images/:key',
    })
    expect(drawings, 'one file per export the design draws, each the bytes Figma answered').toStrictEqual([
      {node: wand.key, format: 'svg', bytes: photograph.length},
      {node: separator.key, format: 'svg', bytes: photograph.length},
    ])
  })

  it('relates the box its export draws in to the box of the node, so a blurred graphic Figma pads is not written at the box it is laid out in', async () => {
    const rows = await Effect.runPromise(
      readDrawnRows({
        tree: glowing,
        design: DESIGN,
        api: {...api, svg: () => Effect.succeed(GLOW_MARKUP)},
        pictures: picturesKeeping([]),
        catalog,
        available: () => Effect.succeed([]),
      }),
    )

    expect(rows.map((row) => row.key)).toStrictEqual([glow.key])
    expect({boxW: rows[0]?.boxW, boxH: rows[0]?.boxH}).toStrictEqual({boxW: GLOW_BOX.w, boxH: GLOW_BOX.h})
    expect(
      {inkX: rows[0]?.inkX, inkY: rows[0]?.inkY, inkW: rows[0]?.inkW, inkH: rows[0]?.inkH},
      'Figma renders a node at the box its ink covers, so the row states that box beside the one the node is laid out in rather than leaving a caller to write a padded export at the smaller of the two',
    ).toStrictEqual({inkX: GLOW_INK.x, inkY: GLOW_INK.y, inkW: GLOW_INK.w, inkH: GLOW_INK.h})
    expect(
      rows[0]?.obtains.obtains === 'svg' && rows[0].obtains.drawsIn,
      'and the markup itself states the same box, which is what says the padding is the export and not the design',
    ).toStrictEqual({x: 0, y: 0, w: GLOW_INK.w, h: GLOW_INK.h})
  })
})
