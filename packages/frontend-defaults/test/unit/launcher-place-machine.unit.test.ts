// @vitest-environment node
import {describe, expect, it} from 'vitest'
import {layoutBoxes} from '../../src/shell/launcher/boxes.js'
import {toPercent} from '../../src/shell/launcher/geometry.js'
import type {Gesture, PlaceState, Settled, Spot} from '../../src/shell/launcher/place.js'
import {anatomy} from '../../src/shell/launcher/place/place.js'
import {
  startPlace,
  transitionPlace,
  type PlaceEffect,
  type PlaceEnv,
  type PlaceEvent,
  type PlaceStep,
} from '../../src/shell/launcher/place/place.rules.js'

describe('the launcher place moves by pure rules', () => {
  const viewport = {width: 1280, height: 800}
  const launcher = {width: 52, height: 52}
  const home: Spot = {kind: 'corner', corner: 'bottom-right'}
  const corner: Settled = {kind: 'floating', spot: home}
  const middle: Settled = {kind: 'floating', spot: {kind: 'point', x: 50, y: 50}}
  const docked = (edge: 'left' | 'right' | 'top' | 'bottom'): Settled => ({kind: 'docked', edge, tab: 50, home})

  const env = (change: {open?: boolean; dockAllowed?: boolean} = {}): PlaceEnv => {
    const open = change.open ?? false
    const dockAllowed = change.dockAllowed ?? true
    return {
      viewport,
      launcher,
      open,
      dockAllowed,
      magnetic: false,
      seed: corner,
      boxes: (state) =>
        layoutBoxes({
          state,
          open,
          viewport,
          launcher,
          panel: {width: 500, height: 680},
          sheet: 0.7,
          dockWidth: 500,
          dockHeight: 400,
          rem: 16,
          phone: false,
          dockAllowed,
        }),
    }
  }

  const idle = (place: Settled): PlaceState => startPlace(place).state
  const press = (x: number, y: number, on: Gesture['on'] = 'launcher'): PlaceEvent => ({
    type: 'press',
    on,
    x,
    y,
    t: 0,
    pointer: 1,
    shift: false,
    carry: null,
  })
  const move = (x: number, y: number, t: number): PlaceEvent => ({type: 'move', x, y, t, shift: false})
  const release = (x: number, y: number, t: number): PlaceEvent => ({type: 'release', x, y, t, shift: false})
  const types = (effects: readonly PlaceEffect[]) => effects.map((effect) => effect.type)

  const fold = (start: PlaceState, events: readonly PlaceEvent[], at: PlaceEnv = env()) =>
    events.reduce<{state: PlaceState; effects: PlaceEffect[]}>(
      (walked, event) => {
        const step: PlaceStep = transitionPlace(walked.state, event, at)
        expect('gesture' in step.state).toBe(step.state.phase !== 'idle')
        return {state: step.state, effects: [...walked.effects, ...step.effects]}
      },
      {state: start, effects: []},
    )

  const throwOut = (walked: {state: PlaceState; effects: PlaceEffect[]}) =>
    Array.from({length: 1000}).reduce<{state: PlaceState; effects: PlaceEffect[]}>(
      (state) => (state.state.phase === 'throwing' ? fold(state.state, [{type: 'throw-step'}]) : state),
      walked,
    )

  describe('a short press is a click and changes nothing', () => {
    it('press, move 3 px, release', () => {
      const walked = fold(idle(corner), [press(1238, 758), move(1241, 758, 10), release(1241, 758, 20)])
      expect(walked.state).toEqual(idle(corner))
      expect(walked.effects).toEqual([])
    })
  })

  describe('a drag past the threshold to the left strip docks at the release height, panel closed', () => {
    it('docks left with the drag start as home', () => {
      const walked = fold(idle(corner), [press(1238, 758), move(10, 400, 16), release(10, 400, 200)])
      expect(walked.state).toEqual(
        idle({kind: 'docked', edge: 'left', tab: toPercent({pos: 374 + (52 - 44) / 2, min: 8, max: 748}), home}),
      )
      expect(types(walked.effects)).toEqual(expect.arrayContaining(['capture', 'save', 'release-capture']))
      expect(types(walked.effects)).not.toContain('close')
    })
  })

  describe('a drag of an open panel launcher past the top docks it as the top drawer, still open', () => {
    it('docks top at the launcher centre', () => {
      const walked = fold(
        idle(corner),
        [press(1238, 758), move(640, -40, 16), release(640, -40, 200)],
        env({open: true}),
      )
      const tab = toPercent({pos: 614 + (52 - 44) / 2, min: 8, max: 1228})
      expect(tab).toBe(50)
      expect(walked.state).toEqual(idle({kind: 'docked', edge: 'top', tab, home}))
      expect(types(walked.effects)).toContain('save')
      expect(types(walked.effects)).not.toContain('close')
    })
  })

  describe('the bottom edge docks the same way', () => {
    it('docks bottom', () => {
      const walked = fold(idle(corner), [press(1238, 758), move(640, 830, 16), release(640, 830, 200)])
      expect(walked.state).toMatchObject({phase: 'idle', place: {kind: 'docked', edge: 'bottom'}})
    })
  })

  describe('a release in a hot corner pins it', () => {
    it('pins top-left', () => {
      const walked = fold(idle(corner), [press(1238, 758), move(20, 20, 16), release(20, 20, 200)])
      expect(walked.state).toEqual(idle({kind: 'floating', spot: {kind: 'corner', corner: 'top-left'}}))
    })
  })

  describe('a held hot corner snoozes after the hold', () => {
    it('holds, snoozes, then drops at a point', () => {
      const hot = fold(idle(corner), [press(1238, 758), move(20, 20, 16)])
      expect(types(hot.effects)).toContain('hold')
      const walked = fold(hot.state, [{type: 'hold-elapsed'}, release(20, 20, 3000)])
      expect(walked.state).toMatchObject({phase: 'idle', place: {kind: 'floating', spot: {kind: 'point', x: 0, y: 0}}})
    })
  })

  describe('a fast release throws and the throw settles', () => {
    it('throws, then settles at a point inside the bounds', () => {
      const thrown = fold(idle(middle), [
        press(640, 400),
        move(620, 400, 16),
        move(600, 400, 32),
        release(600, 400, 32),
      ])
      expect(thrown.state.phase).toBe('throwing')
      expect(types(thrown.effects)).toContain('frame')
      const settled = throwOut(thrown)
      expect(settled.state.phase).toBe('idle')
      expect(settled.state.place).toMatchObject({kind: 'floating', spot: {kind: 'point', y: 50}})
      const spot = settled.state.place.kind === 'floating' ? settled.state.place.spot : home
      expect(spot.kind === 'point' && spot.x > 0 && spot.x < 50).toBe(true)
      expect(settled.effects.at(-1)).toEqual({type: 'save'})
    })
  })

  describe('a release more than 50 ms after the last move does not throw', () => {
    it('drops where it is', () => {
      const walked = fold(idle(middle), [
        press(640, 400),
        move(620, 400, 16),
        move(600, 400, 32),
        release(600, 400, 83),
      ])
      expect(walked.state).toEqual(
        idle({kind: 'floating', spot: {kind: 'point', x: toPercent({pos: 574, min: 16, max: 1212}), y: 50}}),
      )
      expect(types(walked.effects)).toContain('save')
    })
  })

  describe('Escape restores the start in every gesture phase', () => {
    it('pressed, dragging, throwing and pulling', () => {
      const open = env({open: true})
      const phases = [
        {place: corner, events: [press(1238, 758)], at: env()},
        {place: corner, events: [press(1238, 758), move(640, 400, 16)], at: env()},
        {
          place: middle,
          events: [press(640, 400), move(620, 400, 16), move(600, 400, 32), release(600, 400, 32)],
          at: env(),
        },
        {place: docked('left'), events: [press(250, 100, 'header'), move(280, 100, 16)], at: open},
      ]
      const reached = phases.map(({place, events, at}) => {
        const before = fold(idle(place), events, at)
        const walked = fold(before.state, [{type: 'cancel'}], at)
        expect(walked.state).toEqual(idle(place))
        expect(types(walked.effects)).toEqual(expect.arrayContaining(['release-capture', 'cancel-hold']))
        expect(types([...before.effects, ...walked.effects])).not.toContain('save')
        return before.state.phase
      })
      expect(reached).toEqual(['pressed', 'dragging', 'throwing', 'pulling'])
    })
  })

  describe('the docked header pull springs back short and breaks out long', () => {
    it('springs back, then breaks out carrying the panel', () => {
      const open = env({open: true})
      const short = fold(idle(docked('left')), [press(250, 100, 'header'), move(310, 100, 16)], open)
      expect(short.state.phase).toBe('pulling')
      expect(fold(short.state, [release(310, 100, 30)], open).state).toEqual(idle(docked('left')))

      const long = fold(idle(docked('left')), [press(250, 100, 'header'), move(370, 100, 16)], open)
      expect(long.state).toMatchObject({
        phase: 'dragging',
        gesture: {carry: {side: {vertical: 'above', horizontal: 'left'}, height: 680}},
      })
      expect(long.state.place).toEqual({kind: 'floating', spot: home})
      const dropped = fold(long.state, [release(370, 100, 30)], open)
      expect(dropped.state).toMatchObject({phase: 'idle', place: {kind: 'floating', spot: {kind: 'point'}}})
      expect(types(dropped.effects)).toContain('save')
    })
  })

  describe('the tab click opens without moving the place', () => {
    it('opens a left and a top drawer', () => {
      const left = fold(idle(docked('left')), [{type: 'tab-click'}])
      expect(left.effects).toEqual([{type: 'open'}])
      expect(left.state).toEqual(idle(docked('left')))
      const top = fold(idle(docked('top')), [{type: 'tab-click'}])
      expect(top.effects).toEqual([{type: 'open'}])
      expect(top.state).toEqual(idle(docked('top')))
    })
  })

  describe('pulling the tab off the edge drags the launcher under the pointer', () => {
    it('floats the launcher centred on the pointer', () => {
      const walked = fold(idle(docked('top')), [press(640, 9, 'tab'), move(640, 19, 10)])
      expect(walked.state.phase).toBe('dragging')
      expect(walked.state.place).toEqual({kind: 'floating', spot: home})
      const at = 'gesture' in walked.state ? walked.state.gesture.at : {x: 0, y: 0}
      expect({x: at.x + 26, y: at.y + 26}).toEqual({x: 640, y: 19})
    })
  })

  describe('the menu and setting choose an edge or float', () => {
    it('chooses left, top and float', () => {
      const left = fold(idle(corner), [{type: 'choose', at: 'left'}])
      expect(left.state).toEqual(
        idle({kind: 'docked', edge: 'left', tab: toPercent({pos: 732 + 4, min: 8, max: 748}), home}),
      )
      expect(types(left.effects)).toContain('save')
      const top = fold(idle(corner), [{type: 'choose', at: 'top'}])
      expect(top.state).toEqual(
        idle({kind: 'docked', edge: 'top', tab: toPercent({pos: 1212 + 4, min: 8, max: 1228}), home}),
      )
      expect(fold(left.state, [{type: 'choose', at: 'float'}]).state).toEqual(idle(corner))
    })
  })

  describe('with docking not allowed no edge is hot', () => {
    it('drops at a point', () => {
      const walked = fold(
        idle(corner),
        [press(1238, 758), move(10, 400, 16), release(10, 400, 200)],
        env({dockAllowed: false}),
      )
      expect(walked.state).toMatchObject({phase: 'idle', place: {kind: 'floating', spot: {kind: 'point'}}})
    })
  })

  describe('the keys nudge and pin', () => {
    it('nudges 16 px and pins to a corner', () => {
      const nudged = fold(idle(middle), [{type: 'nudge', dx: 1, dy: 0}])
      expect(nudged.state).toEqual(
        idle({kind: 'floating', spot: {kind: 'point', x: toPercent({pos: 614 + 16, min: 16, max: 1212}), y: 50}}),
      )
      const pinned = fold(idle(middle), [{type: 'pin', dx: 1, dy: 1}])
      expect(pinned.state).toEqual(idle({kind: 'floating', spot: {kind: 'corner', corner: 'bottom-right'}}))
    })
  })

  describe('reset returns the seed', () => {
    it('resets a docked place', () => {
      const walked = fold(idle(docked('left')), [{type: 'reset'}])
      expect(walked.state).toEqual(idle(corner))
      expect(types(walked.effects)).toContain('save')
    })
  })

  describe('a gesture never nests', () => {
    it('ignores a press while pressed', () => {
      const pressed = fold(idle(corner), [press(1238, 758)]).state
      const step = transitionPlace(pressed, press(100, 100), env())
      expect(step.state).toBe(pressed)
      expect(step.effects).toEqual([])
    })
  })

  describe('the place is a zag package the agent finds by its parts', () => {
    it('names the launcher, tab and panel under the launcher-place scope', () => {
      const parts = anatomy.build()
      expect(Object.keys(parts)).toEqual(['launcher', 'tab', 'panel'])
      expect(parts.tab.attrs).toEqual({'data-scope': 'launcher-place', 'data-part': 'tab'})
    })
  })
})
