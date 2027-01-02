import {element} from '../utils/nodes.js'
import {describe, expect, it} from 'vitest'
import type {Hint} from '../../src/hints/hint.js'
import type {Tree} from '../../src/model/tree.js'
import type {Edge} from '../../src/model/edge.js'
import type {Delta} from '../../src/model/check.js'
import type {DomNode} from '../../src/model/nodes.js'
import type {Revision} from '../../src/model/mapping.js'
import type {WidthRun} from '../../src/page/intervals.js'
import type {Looked, SourcedTarget} from '../../src/tools/schemas.js'
import {behindTheReadings, readEveryReading} from '../../src/tools/departures.js'

describe('a departure that says nothing says it in its own shape', () => {
  const ROUTE = '/chal1-figma'

  const REVISION = '7' as Revision

  const REGION = '2547:18348'

  const DESIGN = '408:1243'

  const PAGE = '18'

  const INTERVAL: WidthRun = {from: 360, to: 1920, fromEdge: 'range', toEdge: 'range'}

  const WIDTH = 1440

  const flow = (design: string, page: string): Hint => ({
    kind: 'flow',
    target: {model: 'dom', key: page},
    design: {model: 'fom', key: design},
    axis: 'row',
    wrap: 'none',
    align: 'start',
    justify: 'start',
  })

  const pair = (design: string, page: string): Edge => ({
    kind: 'fom-dom',
    left: {model: 'fom', key: design},
    right: {model: 'dom', key: page},
    relation: 'equivalent',
    reason: {by: 'vote', ballots: []},
    confidence: 0.9,
    margin: 0.5,
    moved: null,
  })

  const delta = (hint: Hint, design: string, page: string): Delta => ({
    pair: pair(design, page),
    address: {names: 'node', node: {model: 'dom', key: page}},
    hint,
    stands: 'confident',
    honoured: 'violated',
    observed: 'column',
    commonRegion: {model: 'fom', key: DESIGN},
    expectedByChance: 0.25,
  })

  const TOOK_NO_SHOT: Looked = {
    page: null,
    design: null,
    compared: null,
    differences: [],
    unattributed: [],
    pairs: [],
    sides: [],
    unweighed: [],
    unread: [{level: 'shot', at: null, reason: 'the page refused the shot'}],
  }

  const LOOKED_AND_SAW_ONE: Looked = {
    page: 'a1',
    design: 'b2',
    compared: {
      region: {x: 0, y: 0, w: 40, h: 20},
      outside: {left: 'nothing'},
      scale: 1,
      differing: 16,
      unattributed: 0,
      text: {left: 'out', pixels: 0, differing: 0, reason: 'the design states no text in this region'},
      artwork: {left: 'out', pixels: 0, differing: 0, reason: 'the design states no artwork here', seen: []},
      subpixel: {read: 'unread', reason: 'the comparison found nothing differing in what it weighed'},
    },
    differences: [
      {
        level: 'shot',
        target: {model: 'dom', key: PAGE},
        design: {model: 'fom', key: DESIGN},
        box: {x: 1, y: 1, w: 4, h: 4},
        expectedByChance: 0.1,
      },
    ],
    unattributed: [],
    pairs: [
      {
        level: 'shot',
        target: {model: 'dom', key: PAGE},
        design: {model: 'fom', key: DESIGN},
        box: {x: 0, y: 0, w: 40, h: 20},
        cut: {
          sides: 'both',
          inPage: {x: 0, y: 0, w: 40, h: 20},
          inDesign: {x: 0, y: 0, w: 40, h: 20},
          grew: {grew: 'nothing', reason: 'the design states nothing at this node that paints outside its own box'},
        },
        pixels: 800,
        differing: 16,
        excluded: 0,
        pictures: {
          pictured: 'crops',
          page: 'page-crop',
          design: 'design-crop',
          difference: 'difference-crop',
          alike: false,
        },
        registered: {put: 'measured', dx: 0, dy: 0, atZero: 40, atOffset: 40},
      },
    ],
    sides: [],
    unweighed: [],
    unread: [],
  }

  const SOURCED: SourcedTarget = {
    target: {model: 'dom', key: PAGE},
    source: {file: 'src/App.tsx', line: 12, column: 4, component: 'Nav', props: []},
    component: null,
    unread: null,
  }

  const UNRESOLVED: SourcedTarget = {
    target: {model: 'dom', key: PAGE},
    source: null,
    component: null,
    unread: null,
  }

  const NO_STAMPS_READ = 'this run read no stamp anywhere on the page'

  const BOX = {x: 0, y: 0, w: 40, h: 20}

  const PAGE_ELEMENT = element({key: PAGE, tag: 'div', box: BOX, text: null, children: []})

  const holding = (key: string): Tree<DomNode> => {
    const root = element({key, tag: 'section', box: BOX, text: null, children: [PAGE_ELEMENT]})
    return {root, byKey: {[key]: root, [PAGE]: PAGE_ELEMENT}}
  }

  const pairedPixels = (input: {
    readonly page: string
    readonly design: string
    readonly by: {readonly dx: number; readonly dy: number}
    readonly agreesBetterOff: boolean
  }) => ({
    level: 'shot' as const,
    target: {model: 'dom' as const, key: input.page},
    design: {model: 'fom' as const, key: input.design},
    box: BOX,
    cut: {
      sides: 'both' as const,
      inPage: BOX,
      inDesign: BOX,
      grew: {
        grew: 'nothing' as const,
        reason: 'the design states nothing at this node that paints outside its own box',
      },
    },
    pixels: 800,
    differing: 0,
    excluded: 0,
    pictures: {
      pictured: 'crops' as const,
      page: `${input.page}-page`,
      design: `${input.design}-design`,
      difference: `${input.page}-difference`,
      alike: false,
    },
    registered: {
      put: 'measured' as const,
      ...input.by,
      atZero: input.agreesBetterOff ? 10 : 40,
      atOffset: 40,
    },
  })

  const UNREAD: SourcedTarget = {
    target: {model: 'dom', key: PAGE},
    source: null,
    component: null,
    unread: NO_STAMPS_READ,
  }

  const read = (input: {
    readonly hints: readonly Hint[]
    readonly deltas: readonly Delta[]
    readonly pairs: readonly Edge[]
    readonly named?: readonly Edge[]
    readonly places: readonly SourcedTarget[]
    readonly pixels: Looked
    readonly dom?: Tree<DomNode> | null
  }) =>
    readEveryReading({
      intervals: [{interval: INTERVAL, width: WIDTH, hints: input.hints, deltas: input.deltas}],
      pairs: input.pairs,
      named: input.named ?? [],
      places: input.places,
      pixels: input.pixels,
      dom: input.dom ?? null,
    })

  it('tells a pixel pass that never looked from one that looked and found nothing, a place never sought from one that could not be resolved, and says why a hint reached no verdict at all rather than going missing', () => {
    const hint = flow(DESIGN, PAGE)
    const scored = delta(hint, DESIGN, PAGE)
    const pairs = [pair(DESIGN, PAGE)]

    const atPair = {hints: [hint], deltas: [scored], pairs, places: []}
    const [never] = read({...atPair, pixels: TOOK_NO_SHOT})
    expect(
      never?.pixels,
      'a departure the pass never looked at says unread, carrying the reason the pass stated',
    ).toEqual({
      saw: 'unread',
      unread: [{level: 'shot', at: null, reason: 'the page refused the shot'}],
      pictures: {pictured: 'unread', reason: expect.stringContaining('crop')},
    })

    expect(never).toMatchObject({says: {verdict: 'violated'}})
    const crops = LOOKED_AND_SAW_ONE.pairs[0]?.pictures

    const [clean] = read({
      ...atPair,
      pixels: {
        ...LOOKED_AND_SAW_ONE,
        differences: [],
        pairs: LOOKED_AND_SAW_ONE.pairs.map((one) => ({...one, differing: 0})),
      },
    })
    expect(clean?.pixels, 'a pair with zero differing pixels says nothing').toEqual({saw: 'nothing', pictures: crops})

    expect(clean).toMatchObject({hint, says: {verdict: 'violated'}})

    const [undistinguished] = read({
      ...atPair,
      pixels: {...LOOKED_AND_SAW_ONE, differences: []},
    })
    expect(
      undistinguished?.pixels,
      'a pair with differences below the reporting threshold still carries both counts',
    ).toEqual({
      saw: 'undistinguished',
      pixels: 800,
      differing: 16,
      reason: expect.stringContaining('neither reports a difference here nor rules one out'),
      pictures: crops,
    })

    expect(undistinguished).toMatchObject({
      hint,
      says: {verdict: 'violated', observed: 'column'},
    })

    const [seen] = read({...atPair, pixels: LOOKED_AND_SAW_ONE})
    expect(seen).toMatchObject({
      says: {verdict: 'violated'},
      pixels: {saw: 'differences', differences: LOOKED_AND_SAW_ONE.differences},
    })

    const other = flow('408:9999', '99')
    const elsewhere = read({
      hints: [other],
      deltas: [delta(other, '408:9999', '99')],
      pairs: [pair('408:9999', '99')],
      places: [],
      pixels: LOOKED_AND_SAW_ONE,
    })
    expect(elsewhere[0]).toMatchObject({says: {verdict: 'violated'}})
    expect(
      elsewhere[0]?.pixels,
      'a difference at another node is no evidence at this one, and a node the comparison never read a pair for says it was unweighed rather than that the pass found nothing, because neither reports a difference nor rules one out, carrying no picture of a node nothing was cropped at rather than the picture of some other node',
    ).toEqual({
      saw: 'unweighed',
      pixels: 0,
      reason: expect.stringContaining('neither reports a difference here nor rules one out'),
      pictures: {pictured: 'unread', reason: expect.stringContaining('crop')},
    })

    expect(
      never?.place,
      'a place no lookup was made for says unsought, carries no source at all, and says why none was sought',
    ).toEqual({
      placed: 'unsought',
      target: {model: 'dom', key: PAGE},
      reason: expect.stringContaining('looked none up for it'),
    })

    const [unresolved] = read({hints: [hint], deltas: [scored], pairs, places: [UNRESOLVED], pixels: TOOK_NO_SHOT})
    expect(
      unresolved?.place,
      'a place that was looked up and could not be resolved says so, and is not shaped like one never sought',
    ).toEqual({placed: 'unresolved', target: {model: 'dom', key: PAGE}, component: null})

    const [unread] = read({hints: [hint], deltas: [scored], pairs, places: [UNREAD], pixels: TOOK_NO_SHOT})
    expect(
      unread?.place,
      'a place no stamp table was read for says that with its reason, and is not shaped like a node that carries no stamp',
    ).toEqual({placed: 'unread', target: {model: 'dom', key: PAGE}, component: null, reason: NO_STAMPS_READ})

    const [placed] = read({hints: [hint], deltas: [scored], pairs, places: [SOURCED], pixels: TOOK_NO_SHOT})
    expect(placed?.place).toEqual({
      placed: 'source',
      target: {model: 'dom', key: PAGE},
      source: {file: 'src/App.tsx', line: 12, column: 4, component: 'Nav', props: []},
      component: null,
    })

    const [unpaired] = read({hints: [hint], deltas: [], pairs: [], places: [], pixels: TOOK_NO_SHOT})
    expect(
      unpaired?.says,
      'a hint the check read and reached no verdict on names why, rather than being dropped from the join',
    ).toEqual({answered: 'absent', because: 'unpaired'})

    const [unscored] = read({hints: [hint], deltas: [], pairs, places: [], pixels: TOOK_NO_SHOT})
    expect(
      unscored?.says,
      'a hint whose pair the answer does state and whose verdict it does not says unscored, which is not unpaired',
    ).toEqual({answered: 'absent', because: 'unscored'})

    expect(
      unpaired?.assets,
      'an absent entry no pair names a page node for kept no crop of its own, and says that rather than naming a query that would match nothing',
    ).toEqual({kept: 'none'})

    expect(
      behindTheReadings({held: {mapping: {revision: REVISION}}, route: ROUTE, region: REGION}),
      'the queries behind the readings are facts about the whole answer, so each is stated once: the evidence of a reading over the node the design states it at, which a displaced reading keeps in stated while reporting at the mover in design, and the rows of a run over the region in hand, because a route and a revision retain the rows of every region ever checked under them',
    ).toEqual({
      ballots: {
        from: 'ballots',
        route: ROUTE,
        revision: '7',
        where: 'leftKey == <the stated design node of the reading>',
      },
      assets: {
        from: 'assets',
        route: ROUTE,
        revision: '7',
        where: `picturedNode == <the stated design node of the reading> && region == "${REGION}"`,
      },
      findings: {from: 'findings', route: ROUTE, revision: '7', where: `region == "${REGION}"`},
      unexplained: {from: 'unexplained', route: ROUTE, revision: '7', where: `region == "${REGION}"`},
    })

    expect(
      behindTheReadings({held: null, route: ROUTE, region: REGION}),
      'an answer that read no pairing back has no reading to ask about, so it names no query that would match nothing',
    ).toBe(null)

    const HOLDER = '17'
    const MOVER = '408:1200'
    const shifted = pairedPixels({page: PAGE, design: DESIGN, by: {dx: 6, dy: 0}, agreesBetterOff: true})
    const stillAbove = pairedPixels({page: HOLDER, design: MOVER, by: {dx: 0, dy: 0}, agreesBetterOff: false})
    const honoured: Delta = {...delta(hint, DESIGN, PAGE), honoured: 'honoured', observed: 'row'}
    const [moved] = read({
      hints: [hint],
      deltas: [honoured],
      pairs: [pair(DESIGN, PAGE), pair(MOVER, HOLDER)],
      places: [SOURCED],
      pixels: {...LOOKED_AND_SAW_ONE, differences: [], pairs: [shifted, stillAbove]},
      dom: holding(HOLDER),
    })
    expect(
      {design: moved?.design.key, stated: moved?.stated.key, moved: moved?.displaced?.moved},
      'a reading whose node drew what the design states and sat elsewhere is reported at whatever moved it, and still names the node the design stated it at',
    ).toEqual({design: MOVER, stated: DESIGN, moved: 'by'})
    expect(
      moved?.assets,
      'its crops stay at the stated node the pass cut them at and not at the mover, which is why the one query behind every reading is spelled over stated',
    ).toEqual({kept: 'asked', took: 'fresh'})
    expect(
      {page: moved?.pairing.page?.read, saw: moved?.pixels.saw},
      'so do the pair the verdict was read through and the pixels weighed under it, none of which the mover was ever measured against',
    ).toEqual({page: 'scored', saw: 'nothing'})
  })

  it('says how sure the pairing behind a departure was, never presents a carried confidence as a scored one, and invents no number where no pair names the design node', () => {
    const hint = flow(DESIGN, PAGE)
    const weak: Edge = {...pair(DESIGN, PAGE), reason: {by: 'vote', ballots: []}, confidence: 0.31, margin: 0.04}
    const scored: Delta = {...delta(hint, DESIGN, PAGE), pair: weak}
    const carried: Edge = {
      kind: 'fom-src',
      left: {model: 'fom', key: DESIGN},
      right: {model: 'src', key: 'src/App.tsx:12:4'},
      relation: 'related',
      reason: {by: 'carried', from: {model: 'dom', key: PAGE}},
      confidence: 0.31,
      margin: 0.04,
      moved: null,
    }

    const [sorted] = read({
      hints: [hint],
      deltas: [scored],
      pairs: [weak],
      named: [carried],
      places: [SOURCED],
      pixels: TOOK_NO_SHOT,
    })
    expect(
      sorted?.pairing.page,
      'a departure read through a low-confidence pair reports that confidence on the entry, so a reader sorts it without querying edges',
    ).toEqual({read: 'scored', by: 'vote', confidence: 0.31, margin: 0.04})
    expect(
      sorted?.pairing.source,
      'a departure whose design node was named by a carried edge says it was carried, names the node it passed through, and is bounded by that hop',
    ).toEqual({read: 'carried', through: {model: 'dom', key: PAGE}, confidence: 0.31, margin: 0.04})

    const stronger: Edge = {...carried, right: {model: 'src', key: 'src/Other.tsx:1:1'}, confidence: 0.9, margin: 0.5}
    const [outranked] = read({
      hints: [hint],
      deltas: [scored],
      pairs: [weak],
      named: [carried, stronger],
      places: [SOURCED],
      pixels: TOOK_NO_SHOT,
    })
    expect(
      outranked?.pairing.source,
      'a design node named more than once reports the naming pair that outranks the rest, and never both at once',
    ).toEqual({read: 'carried', through: {model: 'dom', key: PAGE}, confidence: 0.9, margin: 0.5})

    const [unpaired] = read({hints: [hint], deltas: [], pairs: [], places: [], pixels: TOOK_NO_SHOT})
    expect(
      unpaired?.pairing,
      'a departure no pair names answers that it was read through none, rather than inventing a confidence for it',
    ).toEqual({page: null, source: null})
    expect(unpaired?.says, 'and the entry it keeps is the shape it always had').toEqual({
      answered: 'absent',
      because: 'unpaired',
    })

    const [unscored] = read({hints: [hint], deltas: [], pairs: [weak], places: [], pixels: TOOK_NO_SHOT})
    expect(
      unscored?.pairing.page,
      'a hint whose pair the answer states and whose verdict it does not still says how sure that pair was',
    ).toEqual({read: 'scored', by: 'vote', confidence: 0.31, margin: 0.04})
  })
})
