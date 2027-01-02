import {describe, expect, it} from 'vitest'
import type {Edge} from '../../src/model/edge.js'
import type {Tree} from '../../src/model/tree.js'
import type {Delta} from '../../src/model/check.js'
import type {Radius} from '../../src/hints/radius.js'
import type {DomNode} from '../../src/model/nodes.js'
import {readDisplaced} from '../../src/check/displaced.js'
import {readUnexplained} from '../../src/check/unexplained.js'
import {groupedByCause, readEveryReading} from '../../src/tools/departures.js'
import {CheckOutputSchema, type Looked, type LookedDifference, type LookedPair} from '../../src/tools/schemas.js'

describe('a region that differs and no statement explains is a finding of its own, which a verdict of a channel is not', () => {
  const NONE = 0

  const BOX = {x: 10, y: 10, w: 40, h: 20}

  const CERTAIN = 0.001

  const design = (key: string) => ({model: 'fom', key}) as const

  const page = (key: string) => ({model: 'dom', key}) as const

  const differs = (key: string): LookedDifference => ({
    level: 'shot',
    target: page(key),
    design: design(key),
    box: BOX,
    expectedByChance: CERTAIN,
  })

  const DIFFERING_AT_A_PAIR = 120

  const DIFFERING_NO_NODE_OWNS = 80

  const cropped = (input: {readonly key: string; readonly dx: number; readonly dy: number}): LookedPair => ({
    level: 'shot',
    target: page(input.key),
    design: design(input.key),
    box: BOX,
    cut: {
      sides: 'both',
      inPage: BOX,
      inDesign: BOX,
      grew: {grew: 'nothing', reason: 'the design states nothing outside this box'},
    },
    pixels: 800,
    differing: DIFFERING_AT_A_PAIR,
    excluded: NONE,
    pictures: {pictured: 'crops', page: 'a', design: 'b', difference: 'c', alike: false},
    registered:
      input.dx === NONE && input.dy === NONE
        ? {put: 'measured', dx: NONE, dy: NONE, atZero: 900, atOffset: 900}
        : {put: 'measured', dx: input.dx, dy: input.dy, atZero: 400, atOffset: 900},
  })

  const radius = (key: string, token = 'radius.md'): Radius => ({
    kind: 'radius',
    target: page(key),
    design: design(key),
    corners: {token, as: 'rounded-md'},
  })

  const scored = (input: {
    readonly key: string
    readonly honoured: Delta['honoured']
    readonly token?: string
  }): Delta => ({
    hint: radius(input.key, input.token),
    pair: {
      kind: 'fom-dom',
      left: design(input.key),
      right: page(input.key),
      relation: 'equivalent',
      reason: {by: 'vote', ballots: []},
      confidence: 0.9,
      margin: 0.5,
      moved: null,
    },
    address: {names: 'node', node: page(input.key)},
    stands: 'confident',
    honoured: input.honoured,
    observed: '4px',
    commonRegion: null,
    expectedByChance: CERTAIN,
  })

  const looked = (input: {
    readonly differences: readonly LookedDifference[]
    readonly unattributed?: readonly LookedDifference[]
    readonly pairs: readonly LookedPair[]
  }): Looked => {
    const unowned = (input.unattributed ?? []).length * DIFFERING_NO_NODE_OWNS
    return {
      page: 'p',
      design: 'd',
      compared: {
        region: {x: NONE, y: NONE, w: 100, h: 100},
        outside: {left: 'nothing'},
        scale: 1,
        differing: input.pairs.length * DIFFERING_AT_A_PAIR + unowned,
        unattributed: unowned,
        text: {left: 'out', pixels: NONE, differing: NONE, reason: 'the design states no text here'},
        artwork: {left: 'out', pixels: NONE, differing: NONE, reason: 'the design states no artwork here', seen: []},
        subpixel: {read: 'unread', reason: 'the comparison found nothing differing in what it weighed'},
      },
      differences: [...input.differences],
      unattributed: [...(input.unattributed ?? [])],
      pairs: [...input.pairs],
      sides: [],
      unweighed: [],
      unread: [],
    }
  }

  it('says of each region whether nothing states anything about it, whether what was stated was honoured, whether some of it was honoured and the rest reached no verdict, or whether no node owns it at all, and reports none that a violated statement already explains', () => {
    const unnamed: LookedDifference = {level: 'shot', target: null, design: null, box: BOX, expectedByChance: CERTAIN}

    const found = readUnexplained({
      boxes: {
        design: {honoured: {box: BOX}, partly: {box: BOX}},
        page: {honoured: {box: {...BOX, h: 22}}, partly: {box: {...BOX, h: 22}}},
      },
      pixels: looked({
        differences: [differs('unstated'), differs('honoured'), differs('violated'), differs('partly')],
        unattributed: [unnamed],
        pairs: [
          cropped({key: 'unstated', dx: NONE, dy: 1}),
          cropped({key: 'honoured', dx: NONE, dy: NONE}),
          cropped({key: 'violated', dx: NONE, dy: NONE}),
          cropped({key: 'partly', dx: NONE, dy: NONE}),
        ],
      }),
      stated: {
        hints: [radius('honoured'), radius('violated'), radius('partly'), radius('partly', 'radius.lg')],
        deltas: [
          scored({key: 'honoured', honoured: 'honoured'}),
          scored({key: 'violated', honoured: 'violated'}),
          scored({key: 'partly', honoured: 'honoured'}),
          scored({key: 'partly', honoured: 'advisory', token: 'radius.lg'}),
        ],
      },
    })

    expect(
      found.map((one) => [one.design?.key ?? null, one.says]),
      'a region the vocabulary never names, one whose every statement held, and pixels no box owns are three different answers, and the one a violated statement accounts for is not a finding of the pass at all',
    ).toEqual([
      ['unstated', 'unstated'],
      ['honoured', 'honoured'],
      ['partly', 'unscored'],
      [null, 'unnamed'],
    ])
    expect(found.find((one) => one.says === 'honoured')?.why).toContain(
      'height is 20px in the design and 22px on the page',
    )
    expect(
      found.find((one) => one.says === 'unscored')?.why,
      'a region whose statements reached no verdict is the one a reader has least other evidence about, so the size the two sides differ by is said there too and not only where a channel called it right',
    ).toContain('height is 20px in the design and 22px on the page')
    expect(
      found.find((one) => one.says === 'unstated')?.why,
      'and a best offset under the displacement floor is said rather than dropped, because a node the crops register a pixel apart and a node they register exactly are two different facts and no statement the check weighs tells them apart',
    ).toContain('1 down than where each sits, which is within the 2px floor')
    expect(
      found.map((one) => one.why.length > NONE),
      'each says in words what it is, because a reader of one finding is owed more than a word of jargon',
    ).toEqual([true, true, true, true])
    expect(
      found.map((one) => one.contradicts.map((cause) => [cause.kind, cause.answer])),
      'the region whose every statement held names them, as the cause readings groups by, so a reader of it sees the claim its own pixels contradict; the region where one statement held and a sibling reached no verdict names the one that held, because the pixels contradict it whether or not the sibling was in a position to answer; and a region nothing was stated about names none, there being no statement over it to contradict',
    ).toEqual([
      [],
      [['radius', {answered: 'scored', verdict: 'honoured', observed: '4px'}]],
      [['radius', {answered: 'scored', verdict: 'honoured', observed: '4px'}]],
      [],
    ])
    expect(
      found.find((one) => one.says === 'unscored')?.why,
      'and the region that holds both says so in words, naming what reached no verdict beside what the pixels contradict, so unscored is not read as nothing was scored here',
    ).toContain('one statement about it was answered advisory rather than with a verdict')
    expect(
      found.map((one) => one.differing),
      'and carries the count the comparison weighed at that node, so the reader can tell a region that differs everywhere from one that differs in a corner',
    ).toEqual([120, 120, 120, NONE])
  })

  it('checks each member of a cover against the statements read there', () => {
    const key = '2560:871'
    const cover = {id: `fom:${key}`, level: 0}
    const base = scored({key, honoured: 'honoured'})
    const div: Delta = {
      ...base,
      pair: {...base.pair, right: page('div'), relation: 'contains', cover},
      address: {names: 'node', node: page('div')},
      hint: {...radius(key), target: page('div')},
    }
    const targets = [page('div'), page('svg')]
    const pixels = looked({
      differences: targets.map((target) => ({...differs(key), target})),
      pairs: targets.map((target) => ({...cropped({key, dx: NONE, dy: NONE}), target})),
    })
    const stated = {hints: [div.hint], deltas: [div]}
    const found = readUnexplained({pixels, boxes: null, stated})
    expect(found).toMatchObject([
      {target: page('div'), says: 'honoured', contradicts: [{kind: 'radius'}]},
      {target: page('svg'), says: 'unstated', contradicts: []},
    ])
    const violated: Delta = {...div, honoured: 'violated'}
    expect(readUnexplained({pixels, boxes: null, stated: {...stated, deltas: [violated]}})).toMatchObject([
      {target: page('svg'), says: 'unstated', contradicts: []},
    ])
    const svg = {...radius(key), target: page('svg')}
    expect(readUnexplained({pixels, boxes: null, stated: {...stated, hints: [div.hint, svg]}})).toMatchObject([
      {target: page('div'), says: 'honoured'},
      {target: page('svg'), says: 'unscored', contradicts: []},
    ])
    const readings = readEveryReading({
      intervals: [{...stated, width: 1440, interval: {from: 360, to: 1440, fromEdge: 'range', toEdge: 'range'}}],
      pairs: [div.pair],
      named: [],
      places: [],
      pixels,
      dom: null,
    })
    const [group] = CheckOutputSchema.shape.readings.parse(groupedByCause({readings, pixels}))
    expect(group?.seen[0]?.says).toMatchObject({page: page('div'), cover: {...cover, scope: 'member'}})
    expect(found[0]?.contradicts).toEqual([group?.cause])
  })

  it('demotes a node whose two crops agree better displaced than where each sits, because what it draws is intact and something else moved it', () => {
    const found = readUnexplained({
      boxes: null,
      pixels: looked({
        differences: [differs('moved')],
        pairs: [cropped({key: 'moved', dx: NONE, dy: 12})],
      }),
      stated: {hints: [], deltas: []},
    })

    expect(
      found.map((one) => one.says),
      'the node is answered as displaced rather than as a finding of its own, so the pass does not report the thing that moved as the thing that is wrong',
    ).toEqual(['moved'])
    expect(found[0]?.why, 'and says how far it agrees better, so a reader can go looking for what moved it').toContain(
      '12 down',
    )
  })
})

describe('a finding at a node that merely shifted names what moved it, and says so rather than guessing when nothing around it stayed put', () => {
  const NONE = 0

  const BOX = {x: 10, y: 10, w: 40, h: 20}

  const design = (key: string) => ({model: 'fom', key}) as const

  const page = (key: string) => ({model: 'dom', key}) as const

  const paired = (key: string): Edge => ({
    kind: 'fom-dom',
    left: design(key),
    right: page(key),
    relation: 'equivalent',
    reason: {by: 'vote', ballots: []},
    confidence: 0.9,
    margin: 0.5,
    moved: null,
  })

  const cut = {
    sides: 'both',
    inPage: BOX,
    inDesign: BOX,
    grew: {grew: 'nothing', reason: 'the design states nothing outside this box'},
  } as const

  const DIFFERING_AT_A_PAIR = 100

  const held = (input: {readonly key: string; readonly dy: number}): LookedPair => ({
    level: 'shot',
    target: page(input.key),
    design: design(input.key),
    box: BOX,
    cut,
    pixels: 800,
    differing: DIFFERING_AT_A_PAIR,
    excluded: NONE,
    pictures: {pictured: 'crops', page: 'a', design: 'b', difference: 'c', alike: false},
    registered:
      input.dy === NONE
        ? {put: 'measured', dx: NONE, dy: NONE, atZero: 900, atOffset: 900}
        : {put: 'measured', dx: NONE, dy: input.dy, atZero: 400, atOffset: 900},
  })

  const looked = (pairs: readonly LookedPair[]): Looked => ({
    page: 'p',
    design: 'd',
    compared: {
      region: {x: NONE, y: NONE, w: 100, h: 100},
      outside: {left: 'nothing'},
      scale: 1,
      differing: pairs.length * DIFFERING_AT_A_PAIR,
      unattributed: NONE,
      text: {left: 'out', pixels: NONE, differing: NONE, reason: 'the design states no text here'},
      artwork: {left: 'out', pixels: NONE, differing: NONE, reason: 'the design states no artwork here', seen: []},
      subpixel: {read: 'unread', reason: 'the comparison found nothing differing in what it weighed'},
    },
    differences: [],
    unattributed: [],
    pairs: [...pairs],
    sides: [],
    unweighed: [],
    unread: [],
  })

  const readTree = (keys: readonly string[]): Tree<DomNode> => {
    const node = (key: string, children: readonly DomNode[]): DomNode => ({
      key,
      fingerprint: null,
      tag: 'div',
      box: BOX,
      text: null,
      textBoxes: null,
      rendered: null,
      marks: [],
      role: null,
      label: null,
      children,
    })
    const built = keys.toReversed().reduce<DomNode[]>((under, key) => [node(key, under)], [])
    const [root] = built
    if (root === undefined) throw new Error('a tree states at least one node')
    const byKey: Record<string, DomNode> = {}
    const walk = (one: DomNode): void => {
      byKey[one.key] = one
      for (const child of one.children) walk(child)
    }
    walk(root)
    return {root, byKey}
  }

  it('names the nearest node that held it and did not shift with it, so the finding is reported where the fault is', () => {
    const displaced = readDisplaced({
      at: {design: design('badge'), page: page('badge')},
      read: {
        pixels: looked([held({key: 'card', dy: NONE}), held({key: 'wrapper', dy: 8}), held({key: 'badge', dy: 8})]),
        dom: readTree(['card', 'wrapper', 'badge']),
        pairs: [paired('card'), paired('wrapper'), paired('badge')],
      },
    })

    expect(
      displaced?.moved === 'by' ? displaced.mover.design.key : null,
      'the wrapper shifted with the badge, so it did not move it; the card above both stayed put, and that is where the fault is reported',
    ).toBe('card')
    expect(
      displaced?.moved === 'by' ? displaced.by.dy : null,
      'and the finding carries how far the node it was stated at agrees better, which is the evidence it rests on',
    ).toBe(8)
  })

  it('leaves a finding where it was stated, saying nothing here names what moved it, rather than moving it to a guess', () => {
    const displaced = readDisplaced({
      at: {design: design('badge'), page: page('badge')},
      read: {
        pixels: looked([held({key: 'wrapper', dy: 8}), held({key: 'badge', dy: 8})]),
        dom: readTree(['wrapper', 'badge']),
        pairs: [paired('wrapper'), paired('badge')],
      },
    })

    expect(
      displaced?.moved,
      'every node that holds it shifted with it, so the pass cannot say what moved it and does not pretend to',
    ).toBe('unattributed')
    expect(
      displaced?.moved === 'unattributed' ? displaced.why : '',
      'and says that in words, because could not attribute this is not the same claim as this belongs here',
    ).toContain('nothing here names what moved it')
  })
})
