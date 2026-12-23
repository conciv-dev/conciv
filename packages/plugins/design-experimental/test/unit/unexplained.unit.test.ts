import {describe, expect, it} from 'vitest'
import {readUnexplained} from '../../src/check/unexplained.js'
import type {Delta} from '../../src/model/check.js'
import type {Hint} from '../../src/hints/hint.js'
import type {Looked, LookedDifference, LookedPair} from '../../src/tools/schemas.js'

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
    differing: 120,
    excluded: NONE,
    pictures: {pictured: 'crops', page: 'a', design: 'b', difference: 'c', alike: false},
    registered:
      input.dx === NONE && input.dy === NONE
        ? {put: 'measured', dx: NONE, dy: NONE, atZero: 900, atOffset: 900}
        : {put: 'measured', dx: input.dx, dy: input.dy, atZero: 400, atOffset: 900},
  })

  const radius = (key: string): Hint => ({
    kind: 'radius',
    target: page(key),
    design: design(key),
    corners: {token: 'radius.md', as: 'rounded-md'},
  })

  const scored = (input: {readonly key: string; readonly honoured: Delta['honoured']}): Delta => ({
    hint: radius(input.key),
    pair: {
      kind: 'fom-dom',
      left: design(input.key),
      right: page(input.key),
      relation: 'equivalent',
      reason: {by: 'vote', ballots: []},
      confidence: 0.9,
      margin: 0.5,
      pinned: false,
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
  }): Looked => ({
    page: 'p',
    design: 'd',
    compared: {
      region: {x: NONE, y: NONE, w: 100, h: 100},
      outside: {page: NONE, design: NONE},
      scale: 1,
      differing: 400,
      text: {left: 'out', pixels: NONE, differing: NONE, reason: 'the design states no text here'},
    },
    differences: [...input.differences],
    unattributed: [...(input.unattributed ?? [])],
    pairs: [...input.pairs],
    sides: [],
    unread: [],
  })

  it('says of each region whether nothing states anything about it, whether what was stated was honoured, or whether no node owns it at all, and reports none that a violated statement already explains', () => {
    const unnamed: LookedDifference = {level: 'shot', target: null, design: null, box: BOX, expectedByChance: CERTAIN}

    const found = readUnexplained({
      pixels: looked({
        differences: [differs('unstated'), differs('honoured'), differs('violated')],
        unattributed: [unnamed],
        pairs: [
          cropped({key: 'unstated', dx: NONE, dy: NONE}),
          cropped({key: 'honoured', dx: NONE, dy: NONE}),
          cropped({key: 'violated', dx: NONE, dy: NONE}),
        ],
      }),
      stated: {
        hints: [radius('honoured'), radius('violated')],
        deltas: [scored({key: 'honoured', honoured: 'honoured'}), scored({key: 'violated', honoured: 'violated'})],
      },
    })

    expect(
      found.map((one) => [one.design?.key ?? null, one.says]),
      'a region the vocabulary never names, one whose every statement held, and pixels no box owns are three different answers, and the one a violated statement accounts for is not a finding of the pass at all',
    ).toEqual([
      ['unstated', 'unstated'],
      ['honoured', 'honoured'],
      [null, 'unnamed'],
    ])
    expect(
      found.map((one) => one.why.length > NONE),
      'each says in words what it is, because a reader of one finding is owed more than a word of jargon',
    ).toEqual([true, true, true])
    expect(
      found.map((one) => one.differing),
      'and carries the count the comparison weighed at that node, so the reader can tell a region that differs everywhere from one that differs in a corner',
    ).toEqual([120, 120, NONE])
  })

  it('demotes a node whose two crops agree better displaced than where each sits, because what it draws is intact and something else moved it', () => {
    const found = readUnexplained({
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
