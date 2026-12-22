import {describe, expect, it} from 'vitest'
import {readAssetCandidates, readImageLevels, readPairedFrames, type Look} from '../../src/check/image-levels.js'
import type {Compare, Bitmap, Render} from '../../src/check/renders.js'
import type {Edge} from '../../src/model/edge.js'
import type {Box} from '../../src/model/geometry.js'
import type {DomNode, FomNode, Mark} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'
import {MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'

describe('three levels of looking attribute a difference to the node whose box owns it', () => {
  const CHANNELS = 4
  const SIDE = 100
  const OPAQUE = 255
  const PALE = 200
  const STEP = 1
  const NONE = 0
  const ACTUAL_SIZE = 1
  const ORIGIN = {x: 0, y: 0}

  const LEFT: Box = {x: 10, y: 10, w: 30, h: 30}
  const RIGHT: Box = {x: 40, y: 10, w: 30, h: 30}
  const OUTSIDE: Box = {x: 0, y: 70, w: 20, h: 20}
  const SPANNING: Box = {x: 30, y: 15, w: 20, h: 10}

  const inside = (box: Box) => (x: number, y: number) =>
    x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h

  const paint = (side: number, differs: (x: number, y: number) => boolean): Bitmap => {
    const data = new Uint8Array(side * side * CHANNELS)
    for (let y = NONE; y < side; y += STEP) {
      for (let x = NONE; x < side; x += STEP) {
        const at = (y * side + x) * CHANNELS
        data.fill(differs(x, y) ? PALE : OPAQUE, at, at + CHANNELS)
      }
    }
    return {width: side, height: side, data}
  }

  const flat = (side: number): Bitmap => paint(side, () => false)

  const comparePixels: Compare = (page, design) => {
    const differs = new Uint8Array(page.width * page.height)
    for (let index = NONE; index < differs.length; index += STEP) {
      const at = index * CHANNELS
      const apart = [...page.data.subarray(at, at + CHANNELS)].some(
        (value, channel) => value !== design.data[at + channel],
      )
      differs[index] = apart ? STEP : NONE
    }
    return {width: page.width, height: page.height, differs}
  }

  const element = (key: string, box: Box): DomNode => ({
    key,
    fingerprint: null,
    tag: 'div',
    box,
    text: null,
    rendered: null,
    marks: [],
    role: null,
    label: null,
    children: [],
  })

  const dom: Tree<DomNode> = {
    root: element('page', {x: 0, y: 0, w: SIDE, h: SIDE}),
    byKey: {
      page: element('page', {x: 0, y: 0, w: SIDE, h: SIDE}),
      left: element('left', LEFT),
      right: element('right', RIGHT),
    },
  }

  const pair = (design: string, target: string): Edge => ({
    kind: 'fom-dom',
    left: {model: 'fom', key: design},
    right: {model: 'dom', key: target},
    relation: 'equivalent',
    reason: {by: 'name', term: target},
    confidence: 1,
    margin: 1,
    pinned: false,
    moved: null,
  })

  const pairs: readonly Edge[] = [pair('1:1', 'left'), pair('1:2', 'right')]

  const frames = readPairedFrames({pairs, dom})

  const rendered = (page: Render, design: Render): Look => ({
    level: 'shot',
    at: {model: 'fom', key: '1:0'},
    origin: ORIGIN,
    frames,
    taken: {took: 'rendered', page, design},
  })

  const sameScale = (differs: (x: number, y: number) => boolean): Look =>
    rendered({bitmap: paint(SIDE, differs), scale: ACTUAL_SIZE}, {bitmap: flat(SIDE), scale: ACTUAL_SIZE})

  const look = (one: Look) => readImageLevels({looks: [one], compare: comparePixels, tolerances: MEASURED_TOLERANCES})

  it('reports a difference inside a paired node against that node', () => {
    const looked = look(sameScale(inside({x: 15, y: 15, w: 20, h: 20})))

    expect(looked.unread).toEqual([])
    expect(looked.differences.map((difference) => ({target: difference.target, box: difference.box}))).toEqual([
      {target: {model: 'dom', key: 'left'}, box: LEFT},
    ])
  })

  it('reports a difference outside every paired node as unattributed, with its box', () => {
    const looked = look(sameScale(inside(OUTSIDE)))

    expect(looked.unread).toEqual([])
    expect(looked.differences.map((difference) => ({target: difference.target, box: difference.box}))).toEqual([
      {target: null, box: OUTSIDE},
    ])
  })

  it('reports a difference spanning two paired nodes against both', () => {
    const looked = look(sameScale(inside(SPANNING)))

    expect(looked.unread).toEqual([])
    expect(looked.differences.map((difference) => difference.target)).toEqual([
      {model: 'dom', key: 'left'},
      {model: 'dom', key: 'right'},
    ])
  })

  it('reports nothing when the two renderings differ only in anti-aliasing', () => {
    const SCATTER = 37
    const ACROSS = 7
    const DOWN = 13
    const looked = look(sameScale((x, y) => (x * ACROSS + y * DOWN) % SCATTER === NONE))

    expect(looked.differences).toEqual([])
    expect(looked.unread).toEqual([])
  })

  it('reports the level unread when the two sides were taken at scales that do not agree', () => {
    const DOUBLE = 2
    const looked = look(
      rendered({bitmap: flat(SIDE * DOUBLE), scale: DOUBLE}, {bitmap: flat(SIDE), scale: ACTUAL_SIZE}),
    )

    expect(looked.differences).toEqual([])
    expect(looked.unread).toEqual([
      {level: 'shot', at: {model: 'fom', key: '1:0'}, reason: 'the page is at 2x and the design at 1x'},
    ])
  })

  it('names an asset candidate only where the page loaded a file the design does not state', () => {
    const STATED = '/art/hero.png'
    const mark = (source: string): Mark => ({kind: 'image', source, natural: {w: 30, h: 30}, decorative: false})
    const framed = (key: string, box: Box, marks: readonly Mark[]): DomNode => ({...element(key, box), marks})
    const painted = (key: string): FomNode => ({
      key,
      fingerprint: null,
      name: key,
      kind: 'image',
      box: LEFT,
      text: null,
      fills: [{layer: 'image', source: STATED, fit: 'cover', repeat: false}],
      stroke: null,
      effects: [],
      opacity: null,
      autoLayout: null,
      reflow: null,
      sizing: null,
      constraints: null,
      variables: {},
      variants: {},
      clips: null,
      radius: null,
      children: [],
    })
    const marked: Tree<DomNode> = {
      ...dom,
      byKey: {
        ...dom.byKey,
        left: framed('left', LEFT, [mark('/art/placeholder.png')]),
        right: framed('right', RIGHT, [mark(STATED)]),
      },
    }
    const fom: Tree<FomNode> = {root: painted('1:1'), byKey: {'1:1': painted('1:1'), '1:2': painted('1:2')}}

    expect(readAssetCandidates({pairs, dom: marked, fom})).toEqual([
      {
        frame: {target: {model: 'dom', key: 'left'}, design: {model: 'fom', key: '1:1'}, box: LEFT},
        stated: STATED,
        loaded: '/art/placeholder.png',
      },
    ])
  })
})
