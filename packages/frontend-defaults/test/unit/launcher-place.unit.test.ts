import {describe, expect, test} from 'vitest'
import {
  cornerAt,
  cornerCoords,
  directionCorner,
  offScreenEdge,
  quadrantCorner,
  stepAxis,
  toPercent,
  toPixels,
} from '../../src/shell/launcher/geometry.js'
import {readHome, readPlace, seedPlace, type Settled, type Spot} from '../../src/shell/launcher/place.js'

describe('the launcher finds where a drag leaves it', () => {
  const bounds = {minX: 16, minY: 16, maxX: 1212, maxY: 732}
  const viewport = {width: 1280, height: 800}
  const size = {width: 52, height: 52}

  test('a throw slows by friction and bounces off a wall at half speed; a release in a hot corner picks it and a corner sits on the edges of the free space; a flick picks the corner it points to and a small one keeps its start corner; the quadrant of the launcher center names its corner; a center past the right or bottom edge tucks there and one on screen does not; a free spot is kept as a percent of the free space and read back in pixels', () => {
    expect(stepAxis({pos: 100, vel: 20, min: 16, max: 1212})).toEqual({pos: 120, vel: 19})
    expect(stepAxis({pos: 1200, vel: 20, min: 16, max: 1212})).toEqual({pos: 1212, vel: -9.5})
    expect(stepAxis({pos: 20, vel: -20, min: 16, max: 1212})).toEqual({pos: 16, vel: 9.5})

    expect(cornerAt({at: {x: 20, y: 20}, bounds})).toBe('top-left')
    expect(cornerAt({at: {x: 1200, y: 20}, bounds})).toBe('top-right')
    expect(cornerAt({at: {x: 20, y: 720}, bounds})).toBe('bottom-left')
    expect(cornerAt({at: {x: 1200, y: 720}, bounds})).toBe('bottom-right')
    expect(cornerAt({at: {x: 600, y: 20}, bounds})).toBeNull()
    expect(cornerAt({at: {x: 20, y: 400}, bounds})).toBeNull()

    expect(cornerCoords({corner: 'top-left', bounds})).toEqual({x: 16, y: 16})
    expect(cornerCoords({corner: 'bottom-right', bounds})).toEqual({x: 1212, y: 732})

    expect(directionCorner({dx: -40, dy: -40, fallback: 'bottom-right'})).toBe('top-left')
    expect(directionCorner({dx: 40, dy: 2, fallback: 'top-left'})).toBe('top-right')
    expect(directionCorner({dx: 2, dy: 3, fallback: 'bottom-left'})).toBe('bottom-left')
    expect(directionCorner({dx: 2, dy: 3, fallback: null})).toBeNull()

    expect(quadrantCorner({at: {x: 100, y: 100}, size, viewport})).toBe('top-left')
    expect(quadrantCorner({at: {x: 1000, y: 600}, size, viewport})).toBe('bottom-right')

    expect(offScreenEdge({at: {x: 1260, y: 400}, size, viewport})).toBe('right')
    expect(offScreenEdge({at: {x: 600, y: 780}, size, viewport})).toBe('bottom')
    expect(offScreenEdge({at: {x: 600, y: 400}, size, viewport})).toBeNull()

    expect(toPercent({pos: 614, min: 16, max: 1212})).toBe(50)
    expect(toPercent({pos: -50, min: 16, max: 1212})).toBe(0)
    expect(toPercent({pos: 50, min: 16, max: 16})).toBe(0)
    expect(toPixels({percent: 50, min: 16, max: 1212})).toBe(614)
    expect(toPixels({percent: 140, min: 16, max: 1212})).toBe(1212)
  })
})

describe('the launcher place is one saved value', () => {
  const seed: Settled = seedPlace('bottom-right')
  const home: Spot = {kind: 'point', x: 10, y: 20}

  test('a corner position seeds a pinned corner and a middle one a point; a saved docked place reads back whole; the old shape, an unknown edge, a tuck or garbage falls back to the seed; the home of a docked place is where it came from and of a floating one its spot', () => {
    expect(seed).toEqual({kind: 'floating', spot: {kind: 'corner', corner: 'bottom-right'}})
    expect(seedPlace('middle-left')).toEqual({kind: 'floating', spot: {kind: 'point', x: 0, y: 50}})

    expect(readPlace({kind: 'docked', edge: 'top', tab: 50, home}, seed)).toEqual({
      kind: 'docked',
      edge: 'top',
      tab: 50,
      home,
    })
    expect(readPlace({triggerCorner: 'top-left'}, seed)).toBe(seed)
    expect(readPlace({kind: 'docked', edge: 'middle', tab: 50, home}, seed)).toBe(seed)
    expect(readPlace({kind: 'tucked', edge: 'top', along: 30, home}, seed)).toBe(seed)
    expect(readPlace('garbage', seed)).toBe(seed)

    expect(readHome({kind: 'docked', edge: 'top', tab: 30, home})).toBe(home)
    expect(readHome({kind: 'floating', spot: home})).toBe(home)
  })
})
