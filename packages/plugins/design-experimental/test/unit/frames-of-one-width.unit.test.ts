import {describe, expect, it} from 'vitest'
import type {Tree} from '../../src/model/tree.js'
import {element, framed} from '../utils/nodes.js'
import type {PageStamp} from '../../src/page/stamps.js'
import type {CssomNode, DomNode, Measured} from '../../src/model/nodes.js'
import {type DesignFrame, EVERY_WIDTH, governFrames} from '../../src/pairing/governs.js'

describe('several designs drawn at one width keep every width of the page between them', () => {
  const NO_STAMPS: readonly PageStamp[] = []

  const readFrame = (input: {readonly node: string; readonly width: number}): DesignFrame => {
    const root = framed({
      key: input.node,
      kind: 'frame',
      box: {x: 0, y: 0, w: input.width, h: 800},
      text: null,
      children: [],
    })
    return {design: {file: 'OeGlUQ32uOTCQS1uxqMzTL', node: input.node}, tree: {root, byKey: {[input.node]: root}}}
  }

  const pageAt = (width: number): Measured => {
    const root = element({key: '0', tag: 'main', box: {x: 0, y: 0, w: width, h: 800}, text: null, children: []})
    const dom: Tree<DomNode> = {root, byKey: {'0': root}}
    const cssom: Tree<CssomNode> = {
      root: {key: '0', fingerprint: null, declarations: [], properties: {}, container: null},
      byKey: {},
    }
    return {
      width,
      interval: {from: width, to: width, fromEdge: 'range', toEdge: 'range'},
      taken: 'live',
      dom,
      cssom,
      stamps: NO_STAMPS,
    }
  }

  const WIDTHS = [375, 768, 1024, 1440, 1850]

  const readings = WIDTHS.map(pageAt)

  const banded = (frames: readonly DesignFrame[]) => {
    const governing = governFrames({frames, readings})
    return {
      governed: governing.governed.map((one) => ({
        node: one.frame.design.node,
        band: one.band,
        widths: one.readings.map((reading) => reading.width).toSorted((left, right) => left - right),
      })),
      ungoverned: governing.ungoverned.map((one) => one.width),
    }
  }

  const FEATURES = readFrame({node: '2570:1747', width: 1440})

  const TEAM = readFrame({node: '2683:1097', width: 1440})

  const MOBILE = readFrame({node: '2570:1746', width: 375})

  it('gives each of them the whole page, bands only the widths the designs actually differ at, and never fewer widths than one design alone', () => {
    const alone = banded([FEATURES])

    expect(
      alone,
      'one frame governs every width the page was measured at, whatever width that frame is drawn at',
    ).toEqual({
      governed: [{node: '2570:1747', band: EVERY_WIDTH, widths: WIDTHS}],
      ungoverned: [],
    })

    const composed = banded([FEATURES, TEAM])

    expect(
      composed,
      'two designs of two sections of one page are drawn at the same width and are not two renderings of one section, so neither takes a band off the other and the page keeps the 375, 768 and 1024 readings that a band floored at 1440 used to drop: measured live against /features before this, one design answered 25 intervals and 0 ungoverned widths and the pair answered 14 intervals and 18 ungoverned widths',
    ).toEqual({
      governed: [
        {node: '2570:1747', band: EVERY_WIDTH, widths: WIDTHS},
        {node: '2683:1097', band: EVERY_WIDTH, widths: WIDTHS},
      ],
      ungoverned: [],
    })

    const responsive = banded([FEATURES, MOBILE])

    expect(
      responsive,
      'two frames of one section drawn at two widths still split the page between them at the width they differ at, which is what a band is for',
    ).toEqual({
      governed: [
        {node: '2570:1747', band: {from: 1440, to: null}, widths: [1440, 1850]},
        {node: '2570:1746', band: {from: 375, to: 1439}, widths: [375, 768, 1024]},
      ],
      ungoverned: [],
    })
  })
})
