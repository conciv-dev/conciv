import {createMachine, type Params, type Transition} from '@zag-js/core'
import {isEqual} from 'es-toolkit'
import type {PlaceState} from '../place.js'
import * as dom from './place.dom.js'
import {startPlace, transitionPlace, type PlaceEffect, type PlaceEnv, type PlaceStep} from './place.rules.js'
import type {PlaceSchema} from './place.types.js'

const HOT_CORNER_HOLD_MS = 2000

const PHASES: readonly PlaceState['phase'][] = ['idle', 'pressed', 'pulling', 'dragging', 'throwing']

type PlaceParams = Params<PlaceSchema>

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

function step(params: PlaceParams): PlaceStep {
  return transitionPlace(params.context.get('current'), params.event.current(), readEnv(params))
}

function perform(effect: PlaceEffect, params: PlaceParams): void {
  const {context, prop, refs, scope, send} = params
  const win = scope.getWin()
  switch (effect.type) {
    case 'save':
      prop('onPlaceChangeEnd')?.({place: context.get('current').place})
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

const transitions: Transition<PlaceSchema>[] = PHASES.map((phase) => ({
  guard: (params: PlaceParams) => step(params).state.phase === phase,
  target: phase,
  actions: ['apply'],
}))

const machine = createMachine<PlaceSchema>({
  initialState() {
    return 'idle'
  },
  context({prop, bindable}) {
    return {
      current: bindable<PlaceState>(() => ({
        defaultValue: startPlace(prop('place') ?? prop('defaultPlace') ?? prop('seed')).state,
      })),
    }
  },
  refs() {
    return {hold: undefined, frame: undefined}
  },
  watch({track, prop, context}) {
    track([() => JSON.stringify(prop('place') ?? null)], () => {
      const place = prop('place')
      const current = context.get('current')
      if (place && current.phase === 'idle' && !isEqual(place, current.place))
        context.set('current', startPlace(place).state)
    })
  },
  on: {
    press: transitions,
    move: transitions,
    release: transitions,
    cancel: transitions,
    'throw-step': transitions,
    'hold-elapsed': transitions,
    'tab-click': transitions,
    choose: transitions,
    nudge: transitions,
    pin: transitions,
    reset: transitions,
    'place.set': transitions,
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
        const before = params.context.get('current').place
        const {state, effects} = step(params)
        params.context.set('current', state)
        if (!isEqual(before, state.place)) params.prop('onPlaceChange')?.({place: state.place})
        effects.forEach((effect) => perform(effect, params))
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
