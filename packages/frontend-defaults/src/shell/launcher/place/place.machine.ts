import {createMachine, type Params} from '@zag-js/core'
import {isEqual} from 'es-toolkit'
import type {Carry, Gesture, PlaceState, Settled} from '../place.js'
import * as dom from './place.dom.js'
import {transitionPlace, type PlaceEffect, type PlaceEnv} from './place.rules.js'
import type {PlaceSchema} from './place.types.js'

const HOT_CORNER_HOLD_MS = 2000

type PlaceParams = Params<PlaceSchema>

function readView({state, context}: PlaceParams): PlaceState {
  const phase = state.get()
  const place = context.get('place')
  const gesture = context.get('gesture')
  if (phase === 'idle' || !gesture) return {phase: 'idle', place, carry: context.get('carry')}
  if (phase === 'pulling')
    return place.kind === 'docked' ? {phase, place, gesture} : {phase: 'idle', place, carry: null}
  return {phase, place, gesture}
}

function readEnv({prop}: PlaceParams): PlaceEnv {
  return {
    viewport: prop('viewport'),
    launcher: prop('launcher'),
    open: prop('open'),
    dockAllowed: prop('dockAllowed'),
    magnetic: prop('magnetic'),
    seed: prop('seed'),
    boxes: prop('boxes'),
  }
}

function perform(effect: PlaceEffect, params: PlaceParams): void {
  const {context, prop, refs, scope, send} = params
  const win = scope.getWin()
  switch (effect.type) {
    case 'save':
      prop('onPlaceChangeEnd')?.({place: context.get('place')})
      return
    case 'open':
      prop('onOpenRequest')?.()
      return
    case 'close':
      prop('onCloseRequest')?.()
      return
    case 'focus':
      prop('onFocusRequest')?.({target: effect.target})
      return
    case 'hold':
      refs.set(
        'hold',
        win.setTimeout(() => send({type: 'hold-elapsed'}), HOT_CORNER_HOLD_MS),
      )
      return
    case 'cancel-hold':
      win.clearTimeout(refs.get('hold'))
      return
    case 'frame':
      refs.set(
        'frame',
        win.requestAnimationFrame(() => send({type: 'throw-step'})),
      )
      return
    case 'capture':
      dom.getLauncherEl(scope)?.setPointerCapture(effect.pointer)
      return
    case 'release-capture': {
      const el = dom.getLauncherEl(scope)
      if (el?.hasPointerCapture(effect.pointer)) el.releasePointerCapture(effect.pointer)
    }
  }
}

function write(next: PlaceState, params: PlaceParams): void {
  const {context, state} = params
  context.set('place', next.place)
  context.set('gesture', next.phase === 'idle' ? null : next.gesture)
  context.set('carry', next.phase === 'idle' ? next.carry : null)
  if (!state.matches(next.phase)) state.set(next.phase)
}

const machine = createMachine<PlaceSchema>({
  initialState() {
    return 'idle'
  },
  context({prop, bindable}) {
    return {
      place: bindable<Settled>(() => ({
        defaultValue: prop('defaultPlace') ?? prop('seed'),
        value: prop('place'),
        isEqual,
        onChange(place) {
          prop('onPlaceChange')?.({place})
        },
      })),
      gesture: bindable<Gesture | null>(() => ({defaultValue: null})),
      carry: bindable<Carry | null>(() => ({defaultValue: null})),
    }
  },
  refs() {
    return {handled: null, hold: undefined, frame: undefined}
  },
  on: {
    press: {actions: ['apply']},
    move: {actions: ['apply']},
    release: {actions: ['apply']},
    cancel: {actions: ['apply']},
    'throw-step': {actions: ['apply']},
    'hold-elapsed': {actions: ['apply']},
    'tab-click': {actions: ['apply']},
    choose: {actions: ['apply']},
    nudge: {actions: ['apply']},
    pin: {actions: ['apply']},
    reset: {actions: ['apply']},
    'place.set': {actions: ['setPlace']},
  },
  states: {
    idle: {},
    pressed: {},
    pulling: {},
    dragging: {effects: ['clearHold']},
    throwing: {effects: ['clearFrame']},
  },
  implementations: {
    actions: {
      apply(params) {
        const event = params.event.current()
        if (event.type === 'place.set' || params.refs.get('handled') === event) return
        params.refs.set('handled', event)
        const step = transitionPlace(readView(params), event, readEnv(params))
        write(step.state, params)
        step.effects.forEach((effect) => perform(effect, params))
      },
      setPlace({context, event, prop, state}) {
        if (event.type !== 'place.set' || !state.matches('idle')) return
        context.set('place', event.place)
        context.set('carry', null)
        prop('onPlaceChangeEnd')?.({place: event.place})
      },
    },
    effects: {
      clearHold({refs, scope}) {
        return () => scope.getWin().clearTimeout(refs.get('hold'))
      },
      clearFrame({refs, scope}) {
        return () => {
          const frame = refs.get('frame')
          if (frame !== undefined) scope.getWin().cancelAnimationFrame(frame)
        }
      },
    },
  },
})

export {machine}
