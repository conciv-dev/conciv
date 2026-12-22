import {describe, expect, it} from 'vitest'
import {statedIntervals, wholeIntervals} from '../../src/page/reply.js'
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
