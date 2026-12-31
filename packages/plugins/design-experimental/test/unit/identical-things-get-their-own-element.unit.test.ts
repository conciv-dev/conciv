import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {testMatchers} from '../utils/matchers.js'
import {element, framed} from '../utils/nodes.js'
import {composedPairing} from '../utils/pairing.js'
import type {Box} from '../../src/model/geometry.js'
import type {DomNode, FomNode} from '../../src/model/nodes.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'

describe('a table whose rows one component repeats', () => {
  const ROWS = 5
  const PITCH = 64
  const TOP = 130
  const TABLE: Box = {x: 60, y: TOP, w: 700, h: 320}
  const MARKS: readonly Box[] = [
    {x: 3, y: 3, w: 10, h: 14},
    {x: 10, y: 3, w: 8, h: 10},
    {x: 10, y: 3, w: 10, h: 14},
    {x: 3, y: 3, w: 8, h: 10},
    {x: 1, y: 11, w: 6, h: 6},
  ]

  const rowBox = (at: number): Box => ({x: 60, y: TOP + at * PITCH, w: 700, h: 64})
  const cellBox = (at: number): Box => ({x: 60, y: TOP + at * PITCH, w: 213, h: 36})
  const chipBox = (at: number): Box => ({x: 60, y: TOP + at * PITCH, w: 36, h: 36})
  const iconBox = (at: number): Box => ({x: 68, y: TOP + at * PITCH + 8, w: 20, h: 20})
  const titleBox = (at: number): Box => ({x: 104, y: TOP + at * PITCH, w: 169, h: 36})
  const markBox = (at: number, mark: Box): Box => ({
    x: iconBox(at).x + mark.x,
    y: iconBox(at).y + mark.y,
    w: mark.w,
    h: mark.h,
  })

  const designed = () => {
    const held: FomNode[] = []
    const rows = Array.from({length: ROWS}, (unused, at) => {
      const icon = framed({key: `icon-${at}`, kind: 'frame', box: iconBox(at), text: null, children: []})
      const chip = framed({key: `chip-${at}`, kind: 'frame', box: chipBox(at), text: null, children: [icon]})
      const title = framed({
        key: `title-${at}`,
        kind: 'text',
        box: titleBox(at),
        text: `Project ${at}`,
        children: [],
      })
      const cell = framed({key: `cell-${at}`, kind: 'frame', box: cellBox(at), text: null, children: [chip, title]})
      const row = framed({key: `row-${at}`, kind: 'frame', box: rowBox(at), text: null, children: [cell]})
      held.push(icon, chip, title, cell, row)
      return row
    })
    const root = framed({key: 'table', kind: 'frame', box: TABLE, text: null, children: rows})
    return {root, byKey: Object.fromEntries([root, ...held].map((node) => [node.key, node]))}
  }

  const rendered = (offset: number) => {
    const moved = (box: Box): Box => ({...box, x: box.x + offset, y: box.y + offset})
    const held: DomNode[] = []
    const rows = Array.from({length: ROWS}, (unused, at) => {
      const marks = MARKS.map((mark, which) =>
        element({
          key: `/body/table/row${at}/cell/chip/icon/${which}`,
          tag: 'rect',
          box: moved(markBox(at, mark)),
          text: null,
          children: [],
        }),
      )
      const icon = element({
        key: `/body/table/row${at}/cell/chip/icon`,
        tag: 'svg',
        box: moved(iconBox(at)),
        text: null,
        children: marks,
      })
      const chip = element({
        key: `/body/table/row${at}/cell/chip`,
        tag: 'div',
        box: moved(chipBox(at)),
        text: null,
        children: [icon],
      })
      const title = element({
        key: `/body/table/row${at}/cell/title`,
        tag: 'span',
        box: moved(titleBox(at)),
        text: `Project ${at}`,
        children: [],
      })
      const cell = element({
        key: `/body/table/row${at}/cell`,
        tag: 'td',
        box: moved(cellBox(at)),
        text: null,
        children: [chip, title],
      })
      const row = element({
        key: `/body/table/row${at}`,
        tag: 'tr',
        box: moved(rowBox(at)),
        text: null,
        children: [cell],
      })
      held.push(...marks, icon, chip, title, cell, row)
      return row
    })
    const table = element({key: '/body/table', tag: 'table', box: moved(TABLE), text: null, children: rows})
    const page = {x: 0, y: 0, w: 1280, h: 800}
    const body = element({key: '/body', tag: 'body', box: page, text: null, children: [table]})
    return {root: body, byKey: Object.fromEntries([body, table, ...held].map((node) => [node.key, node]))}
  }

  const seatEvery = async (offset: number): Promise<readonly (string | null)[]> => {
    const paired = await Effect.runPromise(
      Effect.gen(function* settle() {
        const composed = yield* composedPairing()
        return yield* runPairing({
          kind: 'fom-dom',
          left: designed(),
          right: rendered(offset),
          seeds: [],
          previous: null,
          explained: null,
          carried: null,
          pairing: {...composed.pairing, matchers: testMatchers()},
          deadline: {ms: 30_000},
          rules: MEASURED_TOLERANCES,
          dialect: NO_DIALECT,
          band: MEASURED_BAND,
          keep: CANDIDATES_KEPT,
          revision: `offset-${offset}`,
        })
      }),
    )
    return Array.from({length: ROWS}, (unused, at) => {
      const seat = paired.value.edges.find((edge) => edge.left.key === `chip-${at}`)
      return seat === undefined ? null : seat.right.key
    })
  }

  const ownChips = Array.from({length: ROWS}, (unused, at) => `/body/table/row${at}/cell/chip`)

  it('seats every repeated chip on the chip of its own row, wherever the page sits', async () => {
    expect(
      await seatEvery(0),
      'a page drawn at the frame origin reads each repeated chip onto the chip of its own row',
    ).toEqual(ownChips)

    expect(
      await seatEvery(32),
      'and the same page moved by half a row pitch states the same five rows, so it answers the same five chips: a design node is paired with the element it is drawn as, not with the element that happens to sit where the frame coordinates put it',
    ).toEqual(ownChips)
  })
})
