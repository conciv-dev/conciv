import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {designErrors} from '../../src/errors/errors.js'
import type {FigmaApi} from '../../src/figma/figma-api.js'
import type {Component, RankedCatalog} from '../../src/model/component.js'
import type {FomNode} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'
import {readDrawnRows} from '../../src/tools/drawn.js'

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
    readonly children?: readonly FomNode[]
  }): FomNode => ({
    key: input.key,
    fingerprint: null,
    name: input.name ?? input.key,
    kind: input.kind,
    box: BOX,
    ink: BOX,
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

  const frame = node({
    key: DESIGN.node,
    kind: 'frame',
    name: 'About us',
    children: [wand, label, separator, held, missing],
  })

  const everyNode = (one: FomNode): readonly FomNode[] => [one, ...one.children.flatMap(everyNode)]

  const tree: Tree<FomNode> = {
    root: frame,
    byKey: Object.fromEntries(everyNode(frame).map((one) => [one.key, one])),
  }

  const unasked = (call: string) => Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: `${call} was not asked`}))

  const api: FigmaApi = {
    svg: () => Effect.succeed(MARKUP),
    fills: () => Effect.succeed({[A_FILL_THE_FILE_HOLDS]: FILL_URL}),
    image: () => unasked('the png render'),
    nodes: () => unasked('the nodes call'),
    variables: () => unasked('the variables call'),
    version: () => unasked('the version call'),
  }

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
    const rows = await Effect.runPromise(
      readDrawnRows({tree, design: DESIGN, api, catalog, available: () => Effect.succeed([])}),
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

    expect(rows[2]).toMatchObject({draws: 'image', obtains: {obtains: 'url', url: FILL_URL}})

    expect(rows[3]?.obtains.obtains).toBe('unobtained')
    expect(rows[3]?.obtains).toMatchObject({
      reason: expect.stringContaining('no such reference'),
      call: '/v1/files/:key/images',
    })
  })
})
