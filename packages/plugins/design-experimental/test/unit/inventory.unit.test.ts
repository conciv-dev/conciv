import {Effect} from 'effect'
import {element} from '../utils/nodes.js'
import {describe, expect, it} from 'vitest'
import type {Ref} from '../../src/model/ref.js'
import type {Edge} from '../../src/model/edge.js'
import type {Tree} from '../../src/model/tree.js'
import {composedPairing} from '../utils/pairing.js'
import {readPlaced} from '../../src/pairing/sides.js'
import type {FindingFacts} from '../../src/model/row.js'
import {accountedFrom} from '../../src/tools/inventory.js'
import type {DomNode, FomNode} from '../../src/model/nodes.js'
import type {Accounted, Region} from '../../src/tools/schemas.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {readUnpaired, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'

describe('the inventory a design read states', () => {
  const FRAME = {file: 'OeGlUQ32uOTCQS1uxqMzTL', node: 'page'}

  const WIDTH = 1280

  const REVISION = '7'

  const BOX = {x: 0, y: 0, w: 320, h: 200}

  const PAINTED = {layer: 'solid', color: {r: 255, g: 255, b: 255, a: 1, token: null}} as const

  const node = (input: {
    readonly key: string
    readonly kind: FomNode['kind']
    readonly paints?: boolean
    readonly text?: string
    readonly children?: readonly FomNode[]
  }): FomNode => ({
    key: input.key,
    fingerprint: null,
    name: input.key,
    kind: input.kind,
    box: BOX,
    ink: BOX,
    clips: null,
    radius: null,
    text: input.text === undefined ? null : {content: input.text, typography: UNTYPED, case: 'original', align: null},
    fills: input.paints === true ? [PAINTED] : [],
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

  const icon = node({key: 'icon', kind: 'image'})

  const wrap = node({key: 'wrap', kind: 'group', children: [icon]})

  const title = node({key: 'title', kind: 'text', text: 'Plans'})

  const price = node({key: 'price', kind: 'text', text: '$9'})

  const card = node({key: 'card', kind: 'frame', paints: true, children: [title, price, wrap]})

  const divider = node({key: 'divider', kind: 'frame', paints: true})

  const frame = node({key: 'page', kind: 'frame', children: [card, divider]})

  const design: Tree<FomNode> = {
    root: frame,
    byKey: {page: frame, card, title, price, wrap, icon, divider},
  }

  const readRegion = (key: string): Region => ({model: 'fom', key})

  const stood = (input: {readonly key: string; readonly state: StandingEntry['standing']['state']}): StandingEntry => {
    const left: Ref = {model: 'fom', key: input.key}
    const right: Ref = {model: 'dom', key: `element:${input.key}`}
    const edge: Edge = {
      kind: 'fom-dom',
      left,
      right,
      relation: 'equivalent',
      confidence: 1,
      margin: 1,
      moved: null,
      reason: {by: 'declared'},
    }
    if (input.state === 'orphan')
      return {
        at: {kind: 'fom-dom', left, right: null},
        standing: {state: 'orphan', tried: [], unseparated: null, why: 'unscored'},
      }
    if (input.state === 'lost')
      return {at: {kind: 'fom-dom', left, right}, standing: {state: 'lost', was: edge, missing: 1}}
    return {at: {kind: 'fom-dom', left, right}, standing: {state: input.state, edge, runs: 1}}
  }

  const mapped = (standings: readonly StandingEntry[]) =>
    reviveMapping({
      edges: standings.flatMap((entry) =>
        entry.standing.state === 'matched' || entry.standing.state === 'tentative' ? [entry.standing.edge] : [],
      ),
      standings,
      revision: REVISION,
      fingerprints: null,
    })

  const cropped = (input: {readonly key: string; readonly page: string; readonly design: string}): FindingFacts => ({
    seq: 1,
    revision: REVISION,
    at: 1,
    region: 'page',
    statement: `statement:${input.key}`,
    cause: `cause:${input.key}`,
    kind: 'fill',
    states: {},
    hint: {
      kind: 'fill',
      design: {model: 'fom', key: input.key},
      target: {model: 'dom', key: `element:${input.key}`},
      share: 'remaining',
      basis: 'content',
    },
    statedKey: input.key,
    designKey: input.key,
    pageKey: `element:${input.key}`,
    widthFrom: WIDTH,
    widthTo: WIDTH,
    widthFromEdge: 'declared',
    widthToEdge: 'declared',
    widths: [WIDTH],
    answered: 'scored',
    verdict: 'honoured',
    because: null,
    stands: 'confident',
    observed: 'the page renders what the design states',
    displaced: null,
    pairing: {page: null, source: null},
    pageConfidence: null,
    pageMargin: null,
    saw: 'nothing',
    placed: 'unsought',
    sourceFile: null,
    sourceLine: null,
    sourceColumn: null,
    component: null,
    pictured: 'crops',
    pageDigest: input.page,
    designDigest: input.design,
    differenceDigest: 'digest:difference',
  })

  const ALIKE = cropped({key: 'card', page: 'digest:same', design: 'digest:same'})

  const UNLIKE = cropped({key: 'card', page: 'digest:page', design: 'digest:design'})

  const readRow = (rows: readonly Accounted[], key: string): Accounted | undefined =>
    rows.find((row) => row.key === key)

  const NOTHING_RENDERED = {x: 0, y: 0, w: 1440, h: 0}

  const unbuiltRoute = (): Tree<DomNode> => {
    const main = element({key: '1', tag: 'main', box: NOTHING_RENDERED, text: null, children: []})
    const root = element({key: '0', tag: 'body', box: NOTHING_RENDERED, text: null, children: [main]})
    return {root, byKey: {'0': root, '1': main}}
  }

  it('names every unit the design owes, and calls them unmatched once a page with nothing built has been paired against', async () => {
    const rows = accountedFrom({
      frame: FRAME,
      tree: design,
      region: readRegion('page'),
      mapping: mapped([]),
      findings: [],
      width: WIDTH,
    })

    expect(rows.map((row) => row.key)).toStrictEqual(['page', 'card', 'title', 'price', 'wrap', 'icon', 'divider'])
    expect(
      rows.every((row) => row.frame.file === FRAME.file && row.frame.node === FRAME.node),
      'every row names the design frame that owes it, so a call pooling several designs is still readable',
    ).toBe(true)
    expect(rows.every((row) => row.state === 'unchecked')).toBe(true)
    expect(rows.every((row) => row.identity === 'unchecked')).toBe(true)
    expect(rows.every((row) => row.at.length === 0)).toBe(true)
    expect(readRow(rows, 'page')?.units).toBe(5)
    expect(readRow(rows, 'card')?.units).toBe(4)
    expect(readRow(rows, 'wrap')).toMatchObject({role: 'group', units: 1})
    expect(readRow(rows, 'icon')).toMatchObject({role: 'graphic', units: 1})
    expect(readRow(rows, 'title')).toMatchObject({role: 'text', units: 1})
    expect(readRow(rows, 'divider')).toMatchObject({role: 'surface', units: 1})

    const page = unbuiltRoute()
    expect(
      readPlaced(page).length,
      'an empty route renders elements that enclose no area, which is why the page side of the solve holds nothing to pair against',
    ).toBe(0)
    const composed = await Effect.runPromise(composedPairing())
    const paired = await Effect.runPromise(
      runPairing({
        kind: 'fom-dom',
        left: design,
        right: page,
        seeds: [],
        previous: null,
        explained: null,
        carried: null,
        pairing: composed.pairing,
        deadline: {ms: 30_000},
        rules: MEASURED_TOLERANCES,
        dialect: NO_DIALECT,
        band: MEASURED_BAND,
        revision: REVISION,
        keep: CANDIDATES_KEPT,
      }),
    )

    expect(paired.value.edges).toStrictEqual([])
    expect(
      readUnpaired(paired.value)
        .map((ref) => ref.key)
        .toSorted(),
      'every node the design states is a node the matcher found no counterpart for, so it is refused by name rather than left out of the answer',
    ).toStrictEqual(['card', 'divider', 'icon', 'page', 'price', 'title', 'wrap'])

    const owed = accountedFrom({
      frame: FRAME,
      tree: design,
      region: readRegion('page'),
      mapping: paired.value,
      findings: [],
      width: WIDTH,
    })

    expect(owed.map((row) => row.key)).toStrictEqual(rows.map((row) => row.key))
    expect(
      owed.every((row) => row.state === 'unmatched' && row.identity === 'unmatched'),
      'the state the skill sends a caller to build is the state an unbuilt page answers, so the inventory is the work list on the one page that most needs one',
    ).toBe(true)
    expect(owed.every((row) => row.at.length === 1 && row.at[0] === WIDTH)).toBe(true)
  })

  it('turns a section whose markup was deleted from on-page to unmatched and keeps its units', () => {
    const built = accountedFrom({
      frame: FRAME,
      tree: design,
      region: readRegion('page'),
      mapping: mapped([stood({key: 'card', state: 'matched'})]),
      findings: [],
      width: WIDTH,
    })
    expect(readRow(built, 'card')).toMatchObject({state: 'on-page', identity: 'paired', units: 4, at: [WIDTH]})

    const deleted = accountedFrom({
      frame: FRAME,
      tree: design,
      region: readRegion('page'),
      mapping: mapped([stood({key: 'card', state: 'orphan'})]),
      findings: [],
      width: WIDTH,
    })
    expect(readRow(deleted, 'card')).toMatchObject({state: 'unmatched', identity: 'unmatched', units: 4, at: [WIDTH]})
  })

  it('discharges the units under a card whose two crops are the same bytes and takes it back when they are not', () => {
    const paired = mapped([stood({key: 'card', state: 'matched'})])

    const covered = accountedFrom({
      frame: FRAME,
      tree: design,
      region: readRegion('page'),
      mapping: paired,
      findings: [ALIKE],
      width: WIDTH,
    })
    expect(covered.map((row) => row.key)).toStrictEqual(['page', 'card', 'divider'])
    expect(readRow(covered, 'card')).toMatchObject({
      state: 'on-page',
      units: 4,
      covers: {units: 3, width: WIDTH, interval: {from: WIDTH, to: WIDTH}},
    })
    expect(readRow(covered, 'page')?.units).toBe(5)

    const inside = accountedFrom({
      frame: FRAME,
      tree: design,
      region: readRegion('card'),
      mapping: paired,
      findings: [ALIKE],
      width: WIDTH,
    })
    expect(inside.map((row) => row.key)).toStrictEqual(['card', 'title', 'price', 'wrap', 'icon'])
    expect(readRow(inside, 'title')).toMatchObject({state: 'covered', identity: 'unchecked', at: [WIDTH]})

    const lapsed = accountedFrom({
      frame: FRAME,
      tree: design,
      region: readRegion('page'),
      mapping: paired,
      findings: [UNLIKE],
      width: WIDTH,
    })
    expect(readRow(lapsed, 'card')?.covers).toBeNull()
    expect(readRow(lapsed, 'title')).toMatchObject({state: 'unchecked', units: 1})
    expect(readRow(lapsed, 'page')?.units).toBe(5)
  })

  it('discharges nothing for a card the comparison weighed and found nothing in once its words are gone', () => {
    const rows = accountedFrom({
      frame: FRAME,
      tree: design,
      region: readRegion('page'),
      mapping: mapped([stood({key: 'card', state: 'matched'})]),
      findings: [UNLIKE],
      width: WIDTH,
    })

    expect(readRow(rows, 'card')?.covers).toBeNull()
    expect(rows.map((row) => row.key)).toStrictEqual(['page', 'card', 'title', 'price', 'wrap', 'icon', 'divider'])
    expect(readRow(rows, 'title')?.state).toBe('unchecked')
  })

  it('counts a drawing once and owes one unit for an instance the design states nothing beneath', () => {
    const paths = [1, 2, 3].map((at) => node({key: `path${String(at)}`, kind: 'vector'}))
    const logo = node({key: 'logo', kind: 'group', children: paths})
    const opaque = node({key: 'opaque', kind: 'instance'})
    const held = node({key: 'held', kind: 'group', children: [logo, opaque]})
    const byKey = Object.fromEntries([held, logo, opaque, ...paths].map((one) => [one.key, one]))

    const rows = accountedFrom({
      frame: {...FRAME, node: 'held'},
      tree: {root: held, byKey},
      region: readRegion('held'),
      mapping: mapped([stood({key: 'opaque', state: 'matched'})]),
      findings: [],
      width: WIDTH,
    })

    expect(rows.map((row) => row.key)).toStrictEqual(['held', 'logo', 'opaque'])
    expect(readRow(rows, 'held')).toMatchObject({role: 'group', units: 2})
    expect(readRow(rows, 'logo')).toMatchObject({role: 'graphic', units: 1})
    expect(
      readRow(rows, 'opaque'),
      'the page owes whatever the instance draws, and a design source that expands none of it states nothing about the page',
    ).toMatchObject({role: 'surface', units: 1, state: 'on-page'})
  })

  it('keeps a descendant of a covering card covered and still records that the matcher found nothing for it', () => {
    const rows = accountedFrom({
      frame: FRAME,
      tree: design,
      region: readRegion('card'),
      mapping: mapped([stood({key: 'card', state: 'matched'}), stood({key: 'title', state: 'orphan'})]),
      findings: [ALIKE],
      width: WIDTH,
    })

    expect(readRow(rows, 'title')).toMatchObject({state: 'covered', identity: 'unmatched'})
    expect(rows.filter((row) => row.state === 'unmatched')).toStrictEqual([])
  })
})
