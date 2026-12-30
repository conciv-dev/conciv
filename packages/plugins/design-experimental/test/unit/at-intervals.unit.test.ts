import {describe, expect, it} from 'vitest'
import type {Hint} from '../../src/hints/hint.js'
import type {Box} from '../../src/model/geometry.js'
import type {WidthRun} from '../../src/page/intervals.js'
import {readFingerprint, type Tree} from '../../src/model/tree.js'
import {comparedAt, designAtIntervals, unionOfIntervals} from '../../src/check/at-intervals.js'
import type {AutoLayout, CssomNode, DomNode, FomNode, FomReflow, FomSizing, Measured} from '../../src/model/nodes.js'

describe('the design is read at every interval the page established', () => {
  const FIXED: FomSizing = {h: 'fixed', v: 'fixed'}

  const FILL: FomSizing = {h: 'fill', v: 'fixed'}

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
    box: Box,
    over: {
      readonly autoLayout?: AutoLayout
      readonly sizing?: FomSizing
      readonly reflow?: FomReflow
      readonly children?: readonly FomNode[]
    } = {},
  ): FomNode => ({
    key,
    fingerprint: readFingerprint(`fp-${key}`),
    name: key,
    kind: 'frame',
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

  const dom = (width: number): Tree<DomNode> => {
    const root: DomNode = {
      key: 'body',
      fingerprint: readFingerprint('fp-body'),
      tag: 'body',
      box: {x: 0, y: 0, w: width, h: 100},
      text: null,
      textBoxes: null,
      rendered: null,
      marks: [],
      role: null,
      label: null,
      children: [],
    }
    return {root, byKey: {body: root}}
  }

  const cssom = (): Tree<CssomNode> => {
    const root: CssomNode = {
      key: 'body',
      fingerprint: readFingerprint('fp-body-style'),
      declarations: [],
      properties: {},
      container: null,
    }
    return {root, byKey: {body: root}}
  }

  const interval = (from: number, to: number): WidthRun => ({from, to, fromEdge: 'range', toEdge: 'range'})

  const reading = (width: number, run: WidthRun): Measured => ({
    width,
    interval: run,
    taken: 'live',
    dom: dom(width),
    cssom: cssom(),
    stamps: [],
  })

  const WIDE = reading(1440, interval(900, 1920))

  const NARROW = reading(600, interval(360, 899))

  it('keeps the drawn frame at the width it was drawn for and evaluates it at the interval it was not, where the design states a reflow rule to be evaluated by', () => {
    const design = readTree(
      node(
        'frame',
        {x: 0, y: 0, w: 1440, h: 100},
        {
          autoLayout: row,
          reflow: {kind: 'wrap', minChildWidth: 1},
          children: [
            node('left', {x: 0, y: 0, w: 1040, h: 100}, {sizing: FILL}),
            node('right', {x: 1040, y: 0, w: 400, h: 100}),
          ],
        },
      ),
    )

    const [wide, narrow] = designAtIntervals({design, readings: [WIDE, NARROW]})

    expect(wide?.design).toBe(design)
    expect(wide?.unevaluable).toEqual([])
    expect(wide?.interval).toEqual(interval(900, 1920))
    expect(narrow?.design?.root.box).toEqual({x: 0, y: 0, w: 600, h: 100})
    expect(narrow?.design?.byKey['left']?.box).toEqual({x: 0, y: 0, w: 200, h: 100})
    expect(narrow?.design?.byKey['right']?.box).toEqual({x: 200, y: 0, w: 400, h: 100})
  })

  it('has no design to compare against away from the width a drawing that states no reflow rule was drawn at, however much auto-layout it states', () => {
    const design = readTree(
      node(
        'frame',
        {x: 0, y: 0, w: 1440, h: 100},
        {autoLayout: row, children: [node('left', {x: 0, y: 0, w: 1040, h: 100}, {sizing: FILL})]},
      ),
    )

    const [wide, narrow] = designAtIntervals({design, readings: [WIDE, NARROW]})

    expect(wide?.design).toBe(design)
    expect(
      narrow?.design,
      'an auto-layout squeezed to another width is an arrangement this reader made up, and a design says how it answers another width in a reflow rule or in a second frame, so without one there is nothing to compare against there',
    ).toBeNull()
    expect(narrow?.unevaluable).toEqual([
      {
        key: 'frame',
        reason:
          "frame states no reflow rule anywhere, so the design is evidence at the 1440px it was drawn at and states nothing at 600px: an auto-layout squeezed to another width is this reader's arrangement and not the designer's, and where a design is responsive it says so in a second frame a re-layout cannot read",
      },
    ])
  })

  it('leaves a node the evaluator could not place out of what is compared at that width, and names a hint read at two intervals once', () => {
    const gap = (key: string): Hint => ({
      kind: 'gap',
      target: {model: 'dom', key: `dom-${key}`},
      design: {model: 'fom', key},
      amount: 'none',
      axis: 'row',
    })

    const {hints: compared} = comparedAt({
      unexpressible: [],
      hints: [gap('placed'), gap('unplaced')],
      unevaluable: [{key: 'unplaced', reason: 'it states no sizing'}],
    })

    expect(compared).toEqual([gap('placed')])
    expect(unionOfIntervals([{hints: compared}, {hints: [gap('placed'), gap('other')]}])).toEqual([
      gap('placed'),
      gap('other'),
    ])
  })
})
