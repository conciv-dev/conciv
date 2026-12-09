import {describe, expect, test} from 'vitest'
import {
  detourAround,
  emitterCurvePoints,
  measureEmitterRoom,
  resolveCurveStyle,
  travelSeconds,
} from '../../src/core/path.js'

describe('the emitter path', () => {
  test.each([
    [
      {x: 200, y: 300},
      {top: 0, left: 0, right: 400},
      {rise: 54, bend: 0},
    ],
    [
      {x: 200, y: 60},
      {top: 0, left: 0, right: 400},
      {rise: 48, bend: 0},
    ],
    [
      {x: 100, y: 32},
      {top: 0, left: 0, right: 400},
      {rise: 20, bend: 47.6},
    ],
    [
      {x: 360, y: 32},
      {top: 0, left: 0, right: 400},
      {rise: 20, bend: -47.6},
    ],
    [
      {x: 200, y: 10},
      {top: 0, left: 0, right: 400},
      {rise: 8, bend: 64.4},
    ],
    [
      {x: 30, y: 32},
      {top: 0, left: 0, right: 60},
      {rise: 20, bend: 18},
    ],
  ])('a tip at %o inside %o gets the room %o', (anchor, bounds, room) => {
    expect(measureEmitterRoom(anchor, bounds)).toEqual(room)
  })

  test.each([
    ['auto', {rise: 54, bend: 0}, 'straight'],
    ['auto', {rise: 20, bend: 47.6}, 'arc'],
    ['hook', {rise: 54, bend: 0}, 'hook'],
  ] as const)('the curve %s in the room %o draws as %s', (style, room, resolved) => {
    expect(resolveCurveStyle(style, room)).toBe(resolved)
  })

  test.each([
    ['arc', {rise: 54, bend: 30}, 0, 2, {x: 60, y: -108}],
    ['hook', {rise: 54, bend: 0}, 0, 1, {x: 0, y: -54}],
    ['fan', {rise: 54, bend: 40}, 0, 1, {x: 22, y: -46.44}],
    ['fan', {rise: 54, bend: 40}, 1, 1, {x: 30.8, y: -54}],
  ] as const)(
    'a %s curve in the room %o for digit %d at scale %d starts at the tip and ends at %o',
    (style, room, index, scale, end) => {
      const points = emitterCurvePoints(style, room, index, scale)
      const first = points.at(0)
      const last = points.at(-1)

      expect(first?.x).toBeCloseTo(0, 3)
      expect(first?.y).toBeCloseTo(0, 3)
      expect(last?.x).toBeCloseTo(end.x, 3)
      expect(last?.y).toBeCloseTo(end.y, 3)
    },
  )

  test.each([
    ['nothing is above the tip', {x: 100, y: 200}, undefined],
    ['the panel is beside the tip', {x: 100, y: 200}, {top: 100, left: 200, right: 300, bottom: 170}],
  ])('no detour when %s', (_case, start, obstacle) => {
    expect(detourAround(start, {top: 0, left: 0, right: 400}, obstacle, {reach: 8, clearance: 10})).toBeUndefined()
  })

  test.each([
    [
      'climbs past the nearer side of a panel above the tip',
      {x: 100, y: 200},
      {top: 0, left: 0, right: 400},
      {top: 100, left: 80, right: 160, bottom: 170},
      {x: -30, y: -128},
      6.1884,
    ],
    [
      'runs along under a panel as wide as the page',
      {x: 60, y: 200},
      {top: 0, left: 0, right: 400},
      {top: 100, left: 5, right: 395, bottom: 170},
      {x: 75.6, y: -20},
      3.7705,
    ],
    [
      'runs along under the top of the page',
      {x: 60, y: 30},
      {top: 0, left: 0, right: 400},
      undefined,
      {x: 75.6, y: -20},
      3.7705,
    ],
    [
      'dips under the top of the page when the tip is right at it',
      {x: 60, y: 4},
      {top: 0, left: 0, right: 400},
      undefined,
      {x: 75.6, y: 6},
      3.2778,
    ],
    [
      'runs along under a panel whose only open side is far away',
      {x: 100, y: 200},
      {top: 0, left: 0, right: 1000},
      {top: 100, left: 5, right: 300, bottom: 170},
      {x: 75.6, y: -20},
      3.7705,
    ],
    [
      'stays inside a panel docked right that holds the tip near its top',
      {x: 630, y: 30},
      {top: 0, left: 0, right: 1000},
      {top: 0, left: 600, right: 1000, bottom: 800},
      {x: 75.6, y: -20},
      3.7705,
    ],
    [
      'dips into the foot bar of a panel docked right and drifts along it',
      {x: 630, y: 739},
      {top: 746, left: 600, right: 1000},
      {top: 0, left: 600, right: 1000, bottom: 800},
      {x: 75.6, y: 17},
      3.6483,
    ],
  ])('the detour %s, never crossing its edge', (_case, start, bounds, obstacle, end, seconds) => {
    const footprint = {reach: 8, clearance: 10}
    const cornerRadius = 8
    const points = detourAround(start, bounds, obstacle, footprint) ?? []
    const absolute = points.map((point) => ({x: start.x + point.x, y: start.y + point.y}))
    const within = (point: {x: number; y: number}): boolean =>
      obstacle !== undefined &&
      point.x > obstacle.left &&
      point.x < obstacle.right &&
      point.y > obstacle.top &&
      point.y < obstacle.bottom
    const holdsStart = within(start)
    const crossed = absolute.filter((point) => within(point) !== holdsStart)
    const aboveRoom = absolute.filter(
      (point) => Math.abs(point.x - start.x) > cornerRadius && point.y < bounds.top + footprint.clearance - 1e-9,
    )
    const pastRun = points.filter((point) => Math.abs(point.x) > 75.6 + 1e-9)
    const doubled = points.map((point) => ({x: point.x * 2, y: point.y * 2}))

    expect(points.at(0)).toEqual({x: 0, y: 0})
    expect(points.at(-1)?.x).toBeCloseTo(end.x, 6)
    expect(points.at(-1)?.y).toBeCloseTo(end.y, 6)
    expect(crossed).toEqual([])
    expect(aboveRoom).toEqual([])
    expect(pastRun).toEqual([])
    expect(travelSeconds(points, 1)).toBeCloseTo(seconds, 3)
    expect(travelSeconds(doubled, 2)).toBeCloseTo(seconds, 3)
  })
})
