import {describe, expect, it} from 'vitest'
import {establishIntervals, readingPlan, PROBE_BUDGET, type WidthPrint} from '../../src/page/intervals.js'

describe('the widths a page is measured at are the intervals it actually has', () => {
  const RANGE = {from: 360, to: 1920}

  const printing = (at: (width: number) => string): {readonly print: WidthPrint; readonly asked: number[]} => {
    const asked: number[] = []
    return {
      asked,
      print: (width) => {
        asked.push(width)
        return Promise.resolve(at(width))
      },
    }
  }

  const bounds = (search: Awaited<ReturnType<typeof establishIntervals>>) =>
    search.intervals.map((one) => [one.from, one.to, one.fromEdge, one.toEdge])

  it('cuts the range at a declared boundary, proves the transition at its pixel, and says so when the stylesheet declares a boundary the structure does not keep', async () => {
    const moved = printing((width) => (width >= 768 ? 'wide' : 'narrow'))
    const proved = await establishIntervals({
      range: RANGE,
      boundaries: [768],
      budget: PROBE_BUDGET,
      print: moved.print,
    })
    const still = printing(() => 'one')
    const unproved = await establishIntervals({
      range: RANGE,
      boundaries: [768],
      budget: PROBE_BUDGET,
      print: still.print,
    })

    expect(moved.asked).toEqual([360, 767, 768, 1920])
    expect(bounds(proved)).toEqual([
      [360, 767, 'range', 'declared'],
      [768, 1920, 'declared', 'range'],
    ])
    expect(proved.probes).toBe(4)
    expect(bounds(unproved)).toEqual([
      [360, 767, 'range', 'declared-unproved'],
      [768, 1920, 'declared-unproved', 'range'],
    ])
    expect(unproved.unestablished).toEqual([])
  })

  it('bisects an undeclared transition to its pixel, costs nothing beyond the two ends when a run has nothing to find, and reads each interval at a width inside it', async () => {
    const wrapped = printing((width) => (width >= 1013 ? 'row' : 'wrapped'))
    const search = await establishIntervals({
      range: RANGE,
      boundaries: [],
      budget: PROBE_BUDGET,
      print: wrapped.print,
    })
    const flat = printing(() => 'one')
    const nothing = await establishIntervals({
      range: RANGE,
      boundaries: [],
      budget: PROBE_BUDGET,
      print: flat.print,
    })
    const plan = readingPlan({intervals: search.intervals, asked: [1280], live: 900})

    expect(bounds(search)).toEqual([
      [360, 1012, 'range', 'bisected'],
      [1013, 1920, 'bisected', 'range'],
    ])
    expect(search.probes).toBeLessThanOrEqual(16)
    expect(bounds(nothing)).toEqual([[360, 1920, 'range', 'range']])
    expect(nothing.probes).toBe(2)
    expect(plan.map((one) => one.width)).toEqual([1280, 900])
    expect(plan.map((one) => one.interval.from)).toEqual([1013, 360])
  })

  it('finds every transition of a page whose structure is not monotonic in width, and never bisects across a declared boundary', async () => {
    const cards = printing((width) => {
      if (width >= 1400) return 'rows2'
      if (width >= 1048) return 'rows3'
      if (width >= 812) return 'rows4'
      if (width >= 764) return 'rows5'
      return 'rows1'
    })

    const search = await establishIntervals({
      range: RANGE,
      boundaries: [1024],
      budget: PROBE_BUDGET,
      print: cards.print,
    })

    expect(search.intervals.map((one) => one.from)).toEqual([360, 764, 812, 1024, 1048, 1400])
    expect(search.intervals.map((one) => one.fromEdge)).toEqual([
      'range',
      'bisected',
      'bisected',
      'declared-unproved',
      'bisected',
      'bisected',
    ])
    expect(search.intervals.every((one) => one.to < 1024 || one.from >= 1024)).toBe(true)
    expect(search.unestablished).toEqual([])
    expect(search.probes).toBeLessThanOrEqual(PROBE_BUDGET)
  })

  it('gives each run its share of the probes so a band it cannot pin leaves the later bands established, says it was the share that ran out rather than the page refusing the width, and still reads that band at the width the caller asked for', async () => {
    const restless = printing((width) => {
      if (width >= 1500) return 'wide2'
      if (width >= 1024) return 'wide'
      return String(width)
    })

    const search = await establishIntervals({
      range: RANGE,
      boundaries: [1024],
      budget: PROBE_BUDGET,
      print: restless.print,
    })

    expect(bounds(search)).toEqual([
      [1024, 1499, 'declared', 'bisected'],
      [1500, 1920, 'bisected', 'range'],
    ])
    expect(search.unestablished.map((one) => [one.from, one.to])).toEqual([[360, 1023]])
    expect(search.unestablished[0]?.reason).toContain('share of the probes')
    expect(search.probes).toBeLessThan(PROBE_BUDGET)
    expect(search.intervals.flatMap((one) => [one.fromEdge, one.toEdge])).not.toContain('unestablished')

    const plan = readingPlan({intervals: search.intervals, asked: [375, 1440], live: 1440})

    expect(plan.map((one) => one.width)).toEqual([375, 1440, 1710])
    expect(plan.find((one) => one.width === 375)?.interval).toEqual({
      from: 375,
      to: 375,
      fromEdge: 'unestablished',
      toEdge: 'unestablished',
    })
  })
})
