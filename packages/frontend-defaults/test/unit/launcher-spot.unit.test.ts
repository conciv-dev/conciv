import {describe, expect, test} from 'vitest'
import {
  cornerAt,
  cornerCoords,
  directionCorner,
  offScreenEdge,
  quadrantCorner,
  seedSpot,
  stepAxis,
  toPercent,
  toPixels,
} from '../../src/shell/launcher/spot.js'

describe('the launcher finds where a drag leaves it', () => {
  const bounds = {minX: 16, minY: 16, maxX: 1212, maxY: 732}
  const viewport = {width: 1280, height: 800}
  const size = {width: 52, height: 52}

  test('a throw moves by its speed, slows by friction, and bounces off a wall at half speed', () => {
    expect(stepAxis({pos: 100, vel: 20, min: 16, max: 1212})).toEqual({pos: 120, vel: 19})
    expect(stepAxis({pos: 1200, vel: 20, min: 16, max: 1212})).toEqual({pos: 1212, vel: -9.5})
    expect(stepAxis({pos: 20, vel: -20, min: 16, max: 1212})).toEqual({pos: 16, vel: 9.5})
  })

  test.each([
    {at: {x: 20, y: 20}, corner: 'top-left'},
    {at: {x: 1200, y: 20}, corner: 'top-right'},
    {at: {x: 20, y: 720}, corner: 'bottom-left'},
    {at: {x: 1200, y: 720}, corner: 'bottom-right'},
    {at: {x: 600, y: 20}, corner: null},
    {at: {x: 20, y: 400}, corner: null},
  ])('a release at $at.x,$at.y is in the hot corner $corner', ({at, corner}) => {
    expect(cornerAt({at, bounds})).toBe(corner)
  })

  test('a corner sits on the edges of the free space', () => {
    expect(cornerCoords({corner: 'top-left', bounds})).toEqual({x: 16, y: 16})
    expect(cornerCoords({corner: 'bottom-right', bounds})).toEqual({x: 1212, y: 732})
  })

  test('a flick picks the corner it points to, and a small one keeps the corner it started in', () => {
    expect(directionCorner({dx: -40, dy: -40, fallback: 'bottom-right'})).toBe('top-left')
    expect(directionCorner({dx: 40, dy: 2, fallback: 'top-left'})).toBe('top-right')
    expect(directionCorner({dx: 2, dy: 3, fallback: 'bottom-left'})).toBe('bottom-left')
    expect(directionCorner({dx: 2, dy: 3, fallback: null})).toBeNull()
  })

  test('the quadrant of the launcher center names its corner', () => {
    expect(quadrantCorner({at: {x: 100, y: 100}, size, viewport})).toBe('top-left')
    expect(quadrantCorner({at: {x: 1000, y: 600}, size, viewport})).toBe('bottom-right')
  })

  test('a launcher whose center leaves the screen tucks into that edge', () => {
    expect(offScreenEdge({at: {x: -40, y: 400}, size, viewport})).toBe('left')
    expect(offScreenEdge({at: {x: 1260, y: 400}, size, viewport})).toBe('right')
    expect(offScreenEdge({at: {x: 600, y: -40}, size, viewport})).toBe('top')
    expect(offScreenEdge({at: {x: 600, y: 780}, size, viewport})).toBe('bottom')
    expect(offScreenEdge({at: {x: 600, y: 400}, size, viewport})).toBeNull()
  })

  test('a free spot is kept as a percent of the free space and read back in pixels', () => {
    expect(toPercent({pos: 614, min: 16, max: 1212})).toBe(50)
    expect(toPercent({pos: -50, min: 16, max: 1212})).toBe(0)
    expect(toPercent({pos: 50, min: 16, max: 16})).toBe(0)
    expect(toPixels({percent: 50, min: 16, max: 1212})).toBe(614)
    expect(toPixels({percent: 140, min: 16, max: 1212})).toBe(1212)
  })

  test('the configured position seeds the first spot', () => {
    expect(seedSpot('top-left')).toEqual({triggerCorner: 'top-left'})
    expect(seedSpot('middle-right')).toEqual({triggerCoords: {x: 100, y: 50}})
  })
})
