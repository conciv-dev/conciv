import {describe, expect, it} from 'vitest'
import {evaluateFomAtWidth} from '../../src/figma/fom-at-width.js'
import type {AutoLayout, FomNode, FomReflow, FomSizing} from '../../src/model/nodes.js'
import {readFingerprint, type Tree} from '../../src/model/tree.js'

describe('a design is laid out at a width it was not drawn at', () => {
  const FIXED: FomSizing = {h: 'fixed', v: 'fixed'}
  const FILL: FomSizing = {h: 'fill', v: 'fixed'}
  const HUG: FomSizing = {h: 'hug', v: 'hug'}

  const row: AutoLayout = {
    axis: 'row',
    gap: 0,
    padding: null,
    align: 'start',
    justify: 'start',
    wrap: false,
    grow: false,
  }

  const node = (
    key: string,
    box: FomNode['box'],
    over: {
      readonly autoLayout?: AutoLayout | null
      readonly sizing?: FomSizing | null
      readonly reflow?: FomReflow | null
      readonly kind?: FomNode['kind']
      readonly children?: readonly FomNode[]
    } = {},
  ): FomNode => ({
    key,
    fingerprint: readFingerprint(`fp-${key}`),
    name: key,
    kind: over.kind ?? 'frame',
    box,
    text: null,
    fills: [],
    stroke: null,
    effects: [],
    opacity: null,
    autoLayout: over.autoLayout ?? null,
    reflow: over.reflow ?? null,
    sizing: over.sizing ?? FIXED,
    constraints: null,
    variables: {},
    ink: null,
    variants: {},
    clips: null,
    radius: null,
    children: over.children ?? [],
  })

  const readTree = (root: FomNode): Tree<FomNode> => {
    const byKey: Record<string, FomNode> = {}
    const index = (one: FomNode): void => {
      byKey[one.key] = one
      for (const child of one.children) index(child)
    }
    index(root)
    return {root, byKey}
  }

  const readBoxes = (tree: Tree<FomNode>, keys: readonly string[]) => keys.map((key) => tree.byKey[key]?.box)

  it('spreads a row of fixed children over the width it is given and keeps every identity', () => {
    const children = [
      node('one', {x: 0, y: 0, w: 100, h: 40}),
      node('two', {x: 250, y: 0, w: 100, h: 40}),
      node('three', {x: 500, y: 0, w: 100, h: 40}),
    ]
    const drawn = readTree(
      node('frame', {x: 0, y: 0, w: 600, h: 40}, {autoLayout: {...row, justify: 'between'}, children}),
    )

    const narrow = evaluateFomAtWidth({tree: drawn, width: 400})

    expect(narrow.tree.root.box).toEqual({x: 0, y: 0, w: 400, h: 40})
    expect(readBoxes(narrow.tree, ['one', 'two', 'three'])).toEqual([
      {x: 0, y: 0, w: 100, h: 40},
      {x: 150, y: 0, w: 100, h: 40},
      {x: 300, y: 0, w: 100, h: 40},
    ])
    expect(Object.keys(narrow.tree.byKey).toSorted()).toEqual(['frame', 'one', 'three', 'two'])
    expect(narrow.tree.byKey['two']?.fingerprint).toBe(drawn.byKey['two']?.fingerprint)
    expect(narrow.unevaluable).toEqual([])
  })

  it('gives a fill child the remainder, and several fill children an equal share of it', () => {
    const padded: AutoLayout = {
      ...row,
      gap: 16,
      padding: {top: 0, right: 24, bottom: 0, left: 24},
    }
    const one = readTree(
      node(
        'frame',
        {x: 0, y: 0, w: 600, h: 40},
        {
          autoLayout: padded,
          children: [
            node('lead', {x: 24, y: 0, w: 100, h: 40}),
            node('body', {x: 140, y: 0, w: 320, h: 40}, {sizing: FILL}),
            node('tail', {x: 476, y: 0, w: 60, h: 40}),
          ],
        },
      ),
    )

    const single = evaluateFomAtWidth({tree: one, width: 500})

    expect(readBoxes(single.tree, ['lead', 'body', 'tail'])).toEqual([
      {x: 24, y: 0, w: 100, h: 40},
      {x: 140, y: 0, w: 260, h: 40},
      {x: 416, y: 0, w: 60, h: 40},
    ])

    const two = readTree(
      node(
        'frame',
        {x: 0, y: 0, w: 600, h: 40},
        {
          autoLayout: padded,
          children: [
            node('narrow', {x: 24, y: 0, w: 100, h: 40}, {sizing: FILL}),
            node('wide', {x: 140, y: 0, w: 300, h: 40}, {sizing: FILL}),
          ],
        },
      ),
    )

    const shared = evaluateFomAtWidth({tree: two, width: 500})

    expect(readBoxes(shared.tree, ['narrow', 'wide'])).toEqual([
      {x: 24, y: 0, w: 218, h: 40},
      {x: 258, y: 0, w: 218, h: 40},
    ])
  })

  it('sizes a hug parent by its own content rather than by the width above it', () => {
    const drawn = readTree(
      node(
        'frame',
        {x: 0, y: 0, w: 600, h: 200},
        {
          autoLayout: row,
          children: [
            node(
              'card',
              {x: 0, y: 0, w: 400, h: 200},
              {
                sizing: HUG,
                autoLayout: {
                  axis: 'column',
                  gap: 8,
                  padding: {top: 12, right: 12, bottom: 12, left: 12},
                  align: 'start',
                  justify: 'start',
                  wrap: false,
                  grow: false,
                },
                children: [node('title', {x: 12, y: 12, w: 200, h: 40}), node('note', {x: 12, y: 60, w: 120, h: 60})],
              },
            ),
          ],
        },
      ),
    )

    const evaluated = evaluateFomAtWidth({tree: drawn, width: 320})

    expect(readBoxes(evaluated.tree, ['card', 'title', 'note'])).toEqual([
      {x: 0, y: 0, w: 224, h: 132},
      {x: 12, y: 12, w: 200, h: 40},
      {x: 12, y: 60, w: 120, h: 60},
    ])
  })

  it('centres and ends a child across the width its parent was given rather than across the widest child on the line', () => {
    const column = (align: AutoLayout['align']): Tree<FomNode> =>
      readTree(
        node(
          'frame',
          {x: 0, y: 0, w: 600, h: 80},
          {
            autoLayout: {...row, axis: 'column', align},
            children: [node('only', {x: 188, y: 0, w: 224, h: 80})],
          },
        ),
      )

    const centred = evaluateFomAtWidth({tree: column('center'), width: 400})
    const ended = evaluateFomAtWidth({tree: column('end'), width: 400})
    const started = evaluateFomAtWidth({tree: column('start'), width: 400})

    expect(readBoxes(centred.tree, ['only'])).toEqual([{x: 88, y: 0, w: 224, h: 80}])
    expect(readBoxes(ended.tree, ['only'])).toEqual([{x: 176, y: 0, w: 224, h: 80}])
    expect(readBoxes(started.tree, ['only'])).toEqual([{x: 0, y: 0, w: 224, h: 80}])
  })

  it('moves a child onto a second line when the inner width no longer holds it', () => {
    const drawn = readTree(
      node(
        'frame',
        {x: 0, y: 0, w: 320, h: 40},
        {
          autoLayout: {...row, gap: 10, wrap: true},
          children: [
            node('one', {x: 0, y: 0, w: 100, h: 40}),
            node('two', {x: 110, y: 0, w: 100, h: 40}),
            node('three', {x: 220, y: 0, w: 100, h: 40}),
          ],
        },
      ),
    )

    const wrapped = evaluateFomAtWidth({tree: drawn, width: 220})

    expect(readBoxes(wrapped.tree, ['one', 'two', 'three'])).toEqual([
      {x: 0, y: 0, w: 100, h: 40},
      {x: 110, y: 0, w: 100, h: 40},
      {x: 0, y: 50, w: 100, h: 40},
    ])
  })

  it('lays a stated stack out as a column below its threshold and as the drawn row above it', () => {
    const drawn = readTree(
      node(
        'frame',
        {x: 0, y: 0, w: 700, h: 40},
        {
          autoLayout: {...row, gap: 20},
          reflow: {kind: 'stack', minChildWidth: 300},
          children: [node('one', {x: 0, y: 0, w: 300, h: 40}), node('two', {x: 320, y: 0, w: 300, h: 40})],
        },
      ),
    )

    const stacked = evaluateFomAtWidth({tree: drawn, width: 500})

    expect(readBoxes(stacked.tree, ['one', 'two'])).toEqual([
      {x: 0, y: 0, w: 300, h: 40},
      {x: 0, y: 60, w: 300, h: 40},
    ])

    const wide = evaluateFomAtWidth({tree: drawn, width: 700})

    expect(readBoxes(wide.tree, ['one', 'two'])).toEqual([
      {x: 0, y: 0, w: 300, h: 40},
      {x: 320, y: 0, w: 300, h: 40},
    ])
  })

  it('reports a frame that states no auto-layout as unevaluable instead of guessing its children', () => {
    const drawn = readTree(
      node(
        'frame',
        {x: 0, y: 0, w: 600, h: 80},
        {
          children: [node('one', {x: 20, y: 20, w: 200, h: 40}), node('two', {x: 380, y: 20, w: 200, h: 40})],
        },
      ),
    )

    const evaluated = evaluateFomAtWidth({tree: drawn, width: 360})

    expect(readBoxes(evaluated.tree, ['one', 'two'])).toEqual([
      {x: 20, y: 20, w: 200, h: 40},
      {x: 380, y: 20, w: 200, h: 40},
    ])
    expect(evaluated.unevaluable).toEqual([
      {key: 'frame', reason: 'frame states no auto-layout, so its 2 children keep the geometry they were drawn with'},
    ])
  })

  it('says a growth the design source never carried is unread rather than saying the design states none', () => {
    const stated = readTree(
      node(
        'frame',
        {x: 0, y: 0, w: 600, h: 80},
        {
          autoLayout: row,
          children: [{...node('one', {x: 0, y: 0, w: 200, h: 40}), sizing: null}],
        },
      ),
    )

    const states = evaluateFomAtWidth({tree: stated, width: 360})

    expect(states.unevaluable).toEqual([
      {key: 'one', reason: 'one states no sizing, so it keeps the 200x40 it was drawn with'},
    ])

    const withheld = evaluateFomAtWidth({
      tree: {
        ...stated,
        unread: [
          {
            facts: ['sizing'],
            how: 'uncarried',
            designSource: 'the Figma desktop server',
            call: 'get_design_context',
            reason: 'this design source writes a growth word it is not read for',
          },
        ],
      },
      width: 360,
    })

    expect(withheld.unevaluable).toEqual([
      {
        key: 'one',
        reason:
          'the growth of one is uncarried by the Figma desktop server at get_design_context, so whether it states one is unread rather than none, and it keeps the 200x40 it was drawn with',
      },
    ])
  })
})
