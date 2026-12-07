import {describe, expect, it} from 'vitest'
import {layoutBoxes, type BoxesInput} from '../../src/shell/launcher/boxes.js'
import type {Carry, Gesture, PlaceState, Settled, Spot} from '../../src/shell/launcher/place.js'

describe('every box comes from the place', () => {
  const home: Spot = {kind: 'corner', corner: 'bottom-right'}
  const corner: Settled = {kind: 'floating', spot: home}
  const docked = (edge: 'left' | 'right' | 'top' | 'bottom'): Extract<Settled, {kind: 'docked'}> => ({
    kind: 'docked',
    edge,
    tab: 50,
    home,
  })
  const idle = (place: Settled): PlaceState => ({phase: 'idle', place, carry: null})
  const input = (state: PlaceState, change: Partial<BoxesInput> = {}): BoxesInput => ({
    state,
    open: false,
    viewport: {width: 1280, height: 800},
    launcher: {width: 52, height: 52},
    panel: {width: 500, height: 680},
    sheet: 0.7,
    dockWidth: 500,
    dockHeight: 400,
    phone: false,
    dockAllowed: true,
    rem: 16,
    ...change,
  })
  const gesture = (change: Partial<Gesture>): Gesture => ({
    start: {x: 0, y: 0},
    at: {x: 0, y: 0},
    grab: {x: 26, y: 26},
    moved: true,
    carry: null,
    snoozed: null,
    velocity: {x: 0, y: 0},
    lastT: 0,
    pointer: 1,
    on: 'launcher',
    ...change,
  })

  it('floating in a corner, closed then open', () => {
    const closed = layoutBoxes(input(idle(corner)))
    expect(closed.launcher).toEqual({box: {left: 1212, top: 732, width: 52, height: 52}, shown: true, foot: false})
    expect(closed.panel.shown).toBe(false)
    expect(closed.tab).toBeNull()

    const open = layoutBoxes(input(idle(corner), {open: true}))
    expect(open.panel).toEqual({
      box: {left: 764, top: 44, width: 500, height: 680},
      shown: true,
      side: {vertical: 'above', horizontal: 'right'},
    })
  })

  it('docked left, closed then open', () => {
    const tab = {left: 0, top: 378, width: 18, height: 44}
    const closed = layoutBoxes(input(idle(docked('left'))))
    expect(closed.tab).toEqual({box: tab, shown: true, edge: 'left'})
    expect(closed.panel.box).toEqual(tab)
    expect(closed.panel.shown).toBe(false)
    expect(closed.launcher.box).toEqual(tab)
    expect(closed.launcher.shown).toBe(false)

    const open = layoutBoxes(input(idle(docked('left')), {open: true}))
    expect(open.panel.box).toEqual({left: 0, top: 0, width: 500, height: 800})
    expect(open.panel.shown).toBe(true)
    expect(open.launcher).toEqual({box: {left: 0, top: 746, width: 500, height: 54}, shown: true, foot: true})
    expect(open.tab).toEqual({box: {left: -18, top: 378, width: 18, height: 44}, shown: false, edge: 'left'})
  })

  it('docked right, open', () => {
    const open = layoutBoxes(input(idle(docked('right')), {open: true}))
    expect(open.panel.box.left).toBe(780)
    expect(open.tab?.box.left).toBe(1280)
    expect(open.tab?.shown).toBe(false)
  })

  it('docked top, closed then open', () => {
    const tab = {left: 618, top: 0, width: 44, height: 18}
    const closed = layoutBoxes(input(idle(docked('top'))))
    expect(closed.tab).toEqual({box: tab, shown: true, edge: 'top'})
    expect(closed.launcher.box).toEqual(tab)
    expect(closed.launcher.shown).toBe(false)
    expect(closed.panel.box).toEqual(tab)
    expect(closed.panel.shown).toBe(false)

    const open = layoutBoxes(input(idle(docked('top')), {open: true}))
    expect(open.panel.box).toEqual({left: 0, top: 0, width: 1280, height: 400})
    expect(open.panel.shown).toBe(true)
    expect(open.launcher).toEqual({box: {left: 0, top: 346, width: 1280, height: 54}, shown: true, foot: true})
    expect(open.tab).toEqual({box: {left: 618, top: -18, width: 44, height: 18}, shown: false, edge: 'top'})
  })

  it('docked bottom, open', () => {
    const open = layoutBoxes(input(idle(docked('bottom')), {open: true}))
    expect(open.panel.box).toEqual({left: 0, top: 400, width: 1280, height: 400})
    expect(open.launcher.box.top).toBe(746)
    expect(open.launcher.foot).toBe(true)
    expect(open.tab?.box.top).toBe(800)
    expect(open.tab?.shown).toBe(false)
  })

  it('a docked place follows the window: the phone sheet, a smaller window, and no docking', () => {
    const phoneClosed = layoutBoxes(input(idle(docked('left')), {phone: true}))
    expect(phoneClosed.tab).toEqual({box: {left: 0, top: 378, width: 18, height: 44}, shown: true, edge: 'left'})

    const phoneOpen = layoutBoxes(input(idle(docked('left')), {phone: true, open: true}))
    expect(phoneOpen.panel.box).toEqual({left: 0, top: 240, width: 1280, height: 560})
    expect(phoneOpen.panel.shown).toBe(true)

    const smaller = layoutBoxes(input(idle(docked('left')), {viewport: {width: 900, height: 600}}))
    expect(smaller.tab?.box.top).toBe(278)

    const refused = layoutBoxes(input(idle(docked('left')), {dockAllowed: false}))
    expect(refused.launcher.box).toEqual({left: 1212, top: 732, width: 52, height: 52})
    expect(refused.launcher.shown).toBe(true)
    expect(refused.tab).toBeNull()
  })

  it('the phone sheet keeps the panel minimum in a short window', () => {
    const short = layoutBoxes(input(idle(corner), {phone: true, open: true, viewport: {width: 600, height: 450}}))
    expect(short.panel.box).toEqual({left: 0, top: 90, width: 600, height: 360})
  })

  it('an open floating panel keeps the side and height it was carried at after the drop', () => {
    const place: Settled = {kind: 'floating', spot: {kind: 'point', x: 50, y: 50}}
    const carry = {side: {vertical: 'below', horizontal: 'left'}, height: 300} satisfies Carry
    const natural = layoutBoxes(input(idle(place), {open: true}))
    expect(natural.panel.side).toEqual({vertical: 'above', horizontal: 'right'})

    const kept = layoutBoxes(input({phase: 'idle', place, carry}, {open: true}))
    expect(kept.launcher.box).toEqual({left: 614, top: 374, width: 52, height: 52})
    expect(kept.panel).toEqual({
      box: {left: 614, top: 434, width: 500, height: 300},
      shown: true,
      side: {vertical: 'below', horizontal: 'left'},
    })
  })

  it('dragging puts the launcher at the gesture and marks the hot edge', () => {
    const past = layoutBoxes(input({phase: 'dragging', place: corner, gesture: gesture({at: {x: 640, y: -40}})}))
    expect(past.launcher.box).toEqual({left: 640, top: -40, width: 52, height: 52})
    expect(past.launcher.shown).toBe(true)
    expect(past.marks).toEqual({corner: null, edge: 'top'})

    const near = layoutBoxes(input({phase: 'dragging', place: corner, gesture: gesture({at: {x: 10, y: 400}})}))
    expect(near.marks.edge).toBe('left')
  })

  it('pulling a docked-open panel moves it a third of the pull', () => {
    const pull = gesture({start: {x: 250, y: 400}, at: {x: 280, y: 400}, grab: {x: 0, y: 0}, on: 'header'})
    const pulled = layoutBoxes(input({phase: 'pulling', place: docked('left'), gesture: pull}, {open: true}))
    expect(pulled.panel.box).toEqual({left: 10, top: 0, width: 500, height: 800})
  })
})
