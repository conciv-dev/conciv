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

  it.each([
    {budget: 1, intervals: [], gap: 360},
    {budget: 2, intervals: [[360, 360, 'range', 'unestablished']], gap: 361},
    {budget: 3, intervals: [[360, 500, 'range', 'unestablished']], gap: 501},
  ])('keeps the established widths even without a cut after $budget probes', async ({budget, intervals, gap}) => {
    const search = await establishIntervals({
      range: {from: 360, to: 640},
      boundaries: [],
      budget,
      print: printing((width) => (width <= 500 ? 'narrow' : 'wide')).print,
    })

    expect(bounds(search)).toEqual(intervals)
    expect(search.unestablished).toMatchObject([{from: gap, to: 640}])
  })

  it('keeps proved cuts when probes run out, reads requested widths in the gap, and saves later runs their share', async () => {
    const restless = printing((width) => {
      if (width >= 373) return 'wide2'
      if (width >= 369) return 'wide'
      if (width >= 367) return 'row'
      if (width >= 362) return 'wrapped'
      return String(width)
    })

    const search = await establishIntervals({
      range: {from: 360, to: 376},
      boundaries: [369],
      budget: 10,
      print: restless.print,
    })

    expect(bounds(search)).toEqual([
      [360, 360, 'range', 'bisected'],
      [361, 361, 'bisected', 'bisected'],
      [362, 364, 'bisected', 'unestablished'],
      [369, 372, 'declared', 'bisected'],
      [373, 376, 'bisected', 'range'],
    ])
    expect(search.unestablished.map((one) => [one.from, one.to])).toEqual([[365, 368]])
    expect(search.unestablished[0]?.reason).toContain('share of the probes')
    expect(search.probes).toBe(10)

    const plan = readingPlan({intervals: search.intervals, asked: [367, 374], live: 374})

    expect(plan.map((one) => one.width)).toEqual([367, 374, 360, 361, 363, 370])
    expect(plan.find((one) => one.width === 367)?.interval).toEqual({
      from: 367,
      to: 367,
      fromEdge: 'unestablished',
      toEdge: 'unestablished',
    })

    const spent = await establishIntervals({
      range: {from: 360, to: 368},
      boundaries: [],
      budget: 5,
      print: restless.print,
    })
    expect(bounds(spent)).toEqual(bounds(search).slice(0, 3))
    expect(spent.unestablished).toMatchObject([{from: 365, to: 368, reason: expect.stringContaining('this call')}])
  })
})
