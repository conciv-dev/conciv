import {describe, expect, it} from 'vitest'
import type {Box} from '../../src/model/geometry.js'
import type {DomNode} from '../../src/model/nodes.js'
import type {StatedDom} from '../../src/page/measurement.js'
import {statedIntervals, wholeIntervals, type WholeRead} from '../../src/page/reply.js'
import {MEASURE_REPLY_CEILING} from '../../src/pairing/tolerances.js'
import {
  byKeyOrder,
  FIRST,
  intervalAt,
  NEXT,
  NOTHING,
  ONE,
  readThroughReply,
  recordedReadings,
  REPLY_WIDTHS,
  sizedAsSent,
} from '../utils/measure-reply.js'

describe('a page measured across more width intervals than one reply could carry whole', () => {
  const INTERVALS_THE_SOCKET_CLOSED_ON = 8

  it('states each interval by what changed since the one before it, and comes back as the whole tree the page read at every one of those widths', async () => {
    const readings = await recordedReadings()
    expect(readings.length).toBeGreaterThanOrEqual(INTERVALS_THE_SOCKET_CLOSED_ON)

    const sent = statedIntervals({readings, budget: MEASURE_REPLY_CEILING.bytes, instead: null})

    expect(sent.unserved).toEqual([])
    expect(sent.stated.map((one) => one.width)).toEqual(readings.map((one) => one.width))

    const reading = await readThroughReply({measured: sent.stated, unserved: [], probes: readings.length}, REPLY_WIDTHS)

    expect(reading.complete).toBe(true)
    expect(reading.unserved).toEqual([])
    expect(reading.value.map((one) => one.width)).toEqual(readings.map((one) => one.width))
    expect(reading.value.map((one) => one.interval)).toEqual(readings.map((one) => one.interval))
    expect(reading.value.map((one) => one.dom.root)).toEqual(readings.map((one) => one.dom))
    expect(reading.value.map((one) => Object.values(one.cssom.byKey).toSorted(byKeyOrder))).toEqual(
      readings.map((one) => [...one.cssom].toSorted(byKeyOrder)),
    )
  })
})

describe('a page that reads the same at every interval of its range', () => {
  const REPEATS = 8

  const WHOLE_SHARE = 0.2

  it('is stated once and echoed by nothing at the intervals after it, and still comes back whole at each of them', async () => {
    const [recorded] = await recordedReadings()
    if (recorded === undefined) throw new Error('the corpus holds no recording to repeat across intervals')
    const readings = REPLY_WIDTHS.slice(FIRST, REPEATS).map((width, at) => ({
      ...recorded,
      width,
      interval: intervalAt(at),
    }))

    const sent = statedIntervals({readings, budget: MEASURE_REPLY_CEILING.bytes, instead: null})
    const after = sent.stated.slice(NEXT)

    expect(sent.stated).toHaveLength(REPEATS)
    expect(after.map((one) => one.dom.length)).toEqual(after.map(() => NOTHING))
    expect(after.map((one) => one.cssom.length)).toEqual(after.map(() => NOTHING))
    expect(after.map((one) => one.gone.length)).toEqual(after.map(() => NOTHING))
    expect(after.map((one) => one.stamps)).toEqual(after.map(() => undefined))
    expect(sizedAsSent(sent.stated)).toBeLessThan(sizedAsSent(readings) * WHOLE_SHARE)

    const whole = wholeIntervals(sent.stated)

    expect(whole.read).toBe('whole')
    expect(whole.read === 'whole' ? whole.readings : []).toEqual(readings)
  })
})

describe('a reading the page cannot fit into what one reply may carry', () => {
  const LIVE = 1440

  it('is named at its width with the reason it was never sent, and the widths that did fit still come back whole', async () => {
    const readings = await recordedReadings()
    const [first] = statedIntervals({readings, budget: MEASURE_REPLY_CEILING.bytes, instead: LIVE}).stated
    if (first === undefined) throw new Error('the corpus holds no recording to state')

    const sent = statedIntervals({readings, budget: sizedAsSent(first) + ONE, instead: LIVE})

    expect(sent.stated).toHaveLength(ONE)
    expect(sent.unserved.map((one) => one.width)).toEqual(readings.slice(NEXT).map((one) => one.width))
    expect(sent.unserved.map((one) => one.instead)).toEqual(readings.slice(NEXT).map(() => LIVE))
    expect(sent.unserved.every((one) => one.reason.includes('did not fit'))).toBe(true)

    const reading = await readThroughReply(
      {measured: sent.stated, unserved: sent.unserved, probes: readings.length},
      REPLY_WIDTHS,
    )

    expect(reading.complete).toBe(false)
    expect(reading.value.map((one) => one.width)).toEqual([readings[FIRST]?.width])
    expect(reading.value[FIRST]?.dom.root).toEqual(readings[FIRST]?.dom)
    expect(reading.unserved.map((one) => one.width)).toEqual(readings.slice(NEXT).map((one) => one.width))
  })
})

describe('a page whose glyph boxes hold still while the boxes around them move', () => {
  const NARROW = 1280

  const WIDE = 1440

  const GLYPHS = [{x: 12, y: 14, w: 9, h: 6}]

  it('carries those glyph boxes back at every interval, because an interval that says nothing about a field is not an interval that says the page stated none', async () => {
    const [recorded] = await recordedReadings()
    if (recorded === undefined) throw new Error('the corpus holds no recording to restate across intervals')
    const written = {...recorded.dom, textBoxes: GLYPHS, text: 'Hello', children: []}
    const readings = [NARROW, WIDE].map((width, at) => ({
      ...recorded,
      width,
      interval: intervalAt(at),
      taken: at === NEXT ? ({how: 'live'} as const) : recorded.taken,
      dom: {...written, box: {...written.box, w: width}},
      cssom: recorded.cssom.filter((one) => one.key === written.key),
    }))

    const sent = statedIntervals({readings, budget: MEASURE_REPLY_CEILING.bytes, instead: null})
    const restated = sent.stated[NEXT]?.dom ?? []

    expect(
      restated.map((one) => one.key),
      'the node is restated at the wider interval, because its own box moved',
    ).toEqual([written.key])
    expect(
      restated.every((one) => one.textBoxes === undefined),
      'its glyph boxes did not move, so the interval says nothing about them rather than restating them',
    ).toBe(true)

    const reading = await readThroughReply({measured: sent.stated, unserved: [], probes: readings.length}, [
      NARROW,
      WIDE,
    ])

    expect(
      reading.value.map((one) => one.dom.root.textBoxes),
      'an interval silent about the glyph boxes carries the ones stated before it, rather than coming back as a page that stated none',
    ).toEqual([GLYPHS, GLYPHS])
  })
})

describe('a field the page states once and a later interval is silent about', () => {
  const NARROW = 0

  const WIDE = 1

  const GLYPHS = [{x: 1, y: 2, w: 3, h: 4}]

  const stated = (node: DomNode): DomNode => ({
    ...node,
    textBoxes: GLYPHS,
    role: 'main',
    label: 'stated',
    children: node.children.map(stated),
  })

  const countNodes = (node: DomNode): number => node.children.reduce((total, child) => total + countNodes(child), ONE)

  const widened = (node: DomNode): DomNode => ({
    ...node,
    box: {...node.box, w: node.box.w + ONE},
    children: node.children.map(widened),
  })

  it('comes back carried at that interval too, for every field of every node, because a reading that loses a field between the page and the pass reports nothing wrong and is simply believed', async () => {
    const [recorded] = await recordedReadings()
    if (recorded === undefined) throw new Error('the corpus holds no recording to restate across intervals')
    const first = {
      ...recorded,
      width: REPLY_WIDTHS[NARROW] ?? NOTHING,
      interval: intervalAt(NARROW),
      dom: stated(recorded.dom),
    }
    const second = {...first, width: REPLY_WIDTHS[WIDE] ?? NOTHING, interval: intervalAt(WIDE), dom: widened(first.dom)}

    const sent = statedIntervals({readings: [first, second], budget: MEASURE_REPLY_CEILING.bytes, instead: null})
    const restated = sent.stated[WIDE]?.dom ?? []

    expect(restated.length, 'every node is restated at the second interval, because every box moved').toBe(
      countNodes(first.dom),
    )
    expect(
      restated.every(
        (one) =>
          one.textBoxes === undefined && one.role === undefined && one.label === undefined && one.box !== undefined,
      ),
      'and each restated row states the box that moved and stays silent about the fields that did not, which is the shape that can lose one',
    ).toBe(true)

    const reading = await readThroughReply({measured: sent.stated, unserved: [], probes: [first, second].length}, [
      REPLY_WIDTHS[NARROW] ?? NOTHING,
      REPLY_WIDTHS[WIDE] ?? NOTHING,
    ])

    expect(
      reading.value.map((one) => one.dom.root),
      'what the page stated at each interval is what the pass is given at each interval, field for field, node for node',
    ).toEqual([first.dom, second.dom])
  })
})

describe('a measurement whose row for a node it never stated whole says nothing about the glyph boxes', () => {
  const ONLY_WIDTH = 1280

  const GLYPHS = [{x: 1, y: 1, w: 2, h: 2}]

  const DRAWS_NO_TEXT: readonly Box[] = []

  const whole: StatedDom & {readonly textBoxes: readonly Box[] | null} = {
    key: '/a',
    fingerprint: null,
    tag: 'main',
    box: {x: 0, y: 0, w: 10, h: 10},
    text: null,
    textBoxes: GLYPHS,
    rendered: null,
    marks: [],
    role: null,
    label: null,
    children: [],
  }

  const readAtOneInterval = (dom: readonly StatedDom[]): WholeRead =>
    wholeIntervals([
      {
        width: ONLY_WIDTH,
        interval: intervalAt(FIRST),
        taken: {how: 'live'},
        root: whole.key,
        dom,
        cssom: [],
        gone: [],
        stamps: [],
      },
    ])

  const readGlyphs = (read: WholeRead): readonly Box[] | null | string =>
    read.read === 'unstated' ? read.detail : (read.readings[FIRST]?.dom.textBoxes ?? null)

  it('comes back as a node stating none rather than being dropped, and still tells an element that draws no text from a node nobody read the glyph boxes of', () => {
    const {textBoxes: unsaid, ...silent} = whole
    void unsaid

    expect(readGlyphs(readAtOneInterval([whole])), 'a row stated whole carries the glyph boxes it states').toEqual(
      GLYPHS,
    )
    expect(
      readGlyphs(readAtOneInterval([silent])),
      'nothing was stated before it, so the merge seeds what nothing has said yet and the node is whole with no glyph boxes, where without the seed it is dropped for a field nothing stated',
    ).toBeNull()
    expect(
      readGlyphs(readAtOneInterval([{...whole, textBoxes: DRAWS_NO_TEXT}])),
      'an element that owns no text of its own states an empty array, and that is not the same answer as nobody having read them',
    ).toEqual(DRAWS_NO_TEXT)
  })
})
