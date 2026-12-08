import {createMachine, type Params} from '@zag-js/core'
import {
  addDomEvent,
  createSharedMutationObserver,
  disableTextSelection,
  raf,
  resizeObserverBorderBox,
  trackPointerMove,
} from '@zag-js/dom-query'
import {isEqual} from 'es-toolkit'
import {LAUNCHER_SIZE, mascotBox, pointSpot, readSide, spotBox, type TriggerCorner} from '../geometry.js'
import {readMs, springAt} from '../../../lib/morph.js'
import {readHome, type Place, type Spot} from '../place.js'
import * as dom from './place.dom.js'
import {
  hotCorner,
  isDrawerPull,
  moveDrag,
  pullBend,
  releasePlace,
  startDrag,
  type Drag,
  type PullBend,
} from './place.drag.js'
import type {PlaceSchema} from './place.types.js'

const HOLD_MS = 2000
const FRAME_MS = 1000 / 60
export const NUDGE = 16

type PlaceParams = Params<PlaceSchema>

function prefersReduced({scope}: Pick<PlaceParams, 'scope'>): boolean {
  return scope.getWin().matchMedia('(prefers-reduced-motion: reduce)').matches
}

function dragInputs({context, prop}: PlaceParams) {
  const value = context.get('value')
  const dockAllowed = prop('dockAllowed')
  return {
    value: dockAllowed ? value : readHome(value),
    viewport: prop('viewport'),
    launcher: context.get('launcherSize'),
    panel: prop('panelSize'),
    dockAllowed,
    open: prop('open') === true,
  }
}

function cornerAtDrag(params: PlaceParams, drag: Drag | null, shift: boolean): TriggerCorner | null {
  const inputs = dragInputs(params)
  return drag && !isDrawerPull(drag, inputs.value)
    ? hotCorner({...inputs, drag, magnetic: params.prop('magnetic') || shift})
    : null
}

function nextDrag(params: PlaceParams): Drag | null {
  const {context, event} = params
  const drag = context.get('drag')
  if (!drag || (event.type !== 'POINTER_MOVE' && event.type !== 'SHIFT.SET')) return drag
  const next =
    event.type === 'POINTER_MOVE' ? moveDrag({...dragInputs(params), drag, point: event.point, t: event.t}) : drag
  return next.snoozed && cornerAtDrag(params, {...next, snoozed: null}, event.shift) !== next.snoozed
    ? {...next, snoozed: null}
    : next
}

function setNext({context, refs}: PlaceParams, value: Place) {
  refs.set('next', value)
  context.set('value', value)
}

function setSpot(params: PlaceParams, spot: Spot) {
  const {viewport, launcher} = dragInputs(params)
  const side = readSide({launcher: spotBox({spot, viewport, launcher}), viewport})
  setNext(params, {kind: 'floating', spot, side})
}

const machine = createMachine<PlaceSchema>({
  initialState: () => 'idle',
  context({prop, bindable}) {
    return {
      value: bindable(() => ({
        defaultValue: prop('defaultValue') ?? prop('seed'),
        value: prop('value'),
        isEqual,
        onChange: (value) => prop('onValueChange')?.({value}),
      })),
      drag: bindable<Drag | null>(() => ({defaultValue: null})),
      bend: bindable<PullBend | null>(() => ({defaultValue: null})),
      launcherSize: bindable(() => ({defaultValue: LAUNCHER_SIZE, isEqual})),
      shift: bindable(() => ({defaultValue: false})),
    }
  },
  refs: () => ({pointer: null, next: null, path: [], throwing: null, clearClick: null}),
  effects: ['trackLauncherSize'],
  exit: ['cancelThrow', 'clearClick'],
  on: {'LAUNCHER.RESIZE': {actions: ['setLauncherSize']}},
  states: {
    idle: {
      entry: ['clearDrag', 'clearBend'],
      on: {
        POINTER_DOWN: {target: 'dragging', actions: ['cancelThrow', 'setDrag']},
        'VALUE.SET': {actions: ['setValue', 'invokeOnValueChangeEnd']},
        NUDGE: {actions: ['nudge', 'invokeOnValueChangeEnd']},
        PIN: {actions: ['pin', 'invokeOnValueChangeEnd']},
        RESET: {actions: ['reset', 'invokeOnValueChangeEnd']},
      },
    },
    dragging: {
      effects: ['trackPointerMove', 'trackKeys'],
      initial: 'moving',
      on: {
        POINTER_UP: [
          {guard: 'bent', target: 'springing', actions: ['suppressClick', 'clearDrag']},
          {target: 'idle', actions: ['release', 'invokeOnValueChangeEnd', 'playThrow', 'suppressClick']},
        ],
        ESCAPE: [{guard: 'bent', target: 'springing', actions: ['clearDrag']}, {target: 'idle'}],
      },
      states: {
        moving: {
          on: {
            POINTER_MOVE: [{guard: 'entersCorner', target: 'cornered', actions: ['moveDrag']}, {actions: ['moveDrag']}],
            'SHIFT.SET': [{guard: 'entersCorner', target: 'cornered', actions: ['setShift']}, {actions: ['setShift']}],
          },
        },
        cornered: {
          effects: ['waitForHold'],
          on: {
            POINTER_MOVE: [{guard: 'leavesCorner', target: 'moving', actions: ['moveDrag']}, {actions: ['moveDrag']}],
            'SHIFT.SET': [{guard: 'leavesCorner', target: 'moving', actions: ['setShift']}, {actions: ['setShift']}],
            HOLD: {target: 'moving', actions: ['snoozeCorner']},
          },
        },
      },
    },
    springing: {
      effects: ['springBend'],
      on: {
        SPRUNG: {target: 'idle'},
        POINTER_DOWN: {target: 'dragging', actions: ['cancelThrow', 'clearBend', 'setDrag']},
        'VALUE.SET': {target: 'idle', actions: ['setValue', 'invokeOnValueChangeEnd']},
        NUDGE: {target: 'idle', actions: ['nudge', 'invokeOnValueChangeEnd']},
        PIN: {target: 'idle', actions: ['pin', 'invokeOnValueChangeEnd']},
        RESET: {target: 'idle', actions: ['reset', 'invokeOnValueChangeEnd']},
      },
    },
  },
  implementations: {
    guards: {
      entersCorner(params) {
        const {event} = params
        return 'shift' in event && cornerAtDrag(params, nextDrag(params), event.shift) !== null
      },
      bent({context}) {
        return context.get('bend') !== null
      },
      leavesCorner(params) {
        const {event, context} = params
        return (
          'shift' in event &&
          cornerAtDrag(params, nextDrag(params), event.shift) !==
            cornerAtDrag(params, context.get('drag'), context.get('shift'))
        )
      },
    },
    effects: {
      trackLauncherSize({scope, send, track, prop}) {
        let watched: HTMLElement | null = null
        let unwatch: VoidFunction | undefined
        let unwatchChildren: VoidFunction | undefined
        let cancelFrame: VoidFunction | undefined
        const children = createSharedMutationObserver({childList: true})
        const observe = () => {
          const launcher = dom.getLauncherEl(scope)
          if (launcher === watched) return
          unwatch?.()
          watched = launcher
          unwatch = launcher
            ? resizeObserverBorderBox.observe(launcher, () => {
                if (launcher.hasAttribute('data-foot')) return
                const {width, height} = dom.measureBox(launcher)
                if (width && height) send({type: 'LAUNCHER.RESIZE', size: {width, height}})
              })
            : undefined
        }
        const connect = () => {
          unwatchChildren?.()
          const root = dom.getRootEl(scope)
          unwatchChildren = root ? children.observe(root, observe) : undefined
          observe()
        }
        connect()
        track([() => prop('launcherShown')], () => {
          cancelFrame?.()
          cancelFrame = raf(connect)
        })
        return () => {
          cancelFrame?.()
          unwatchChildren?.()
          unwatch?.()
        }
      },
      trackPointerMove({scope, send, refs}) {
        const doc = scope.getDoc()
        const restoreSelection = disableTextSelection({doc, target: doc.documentElement})
        const untrackPointer = trackPointerMove(doc, {
          onPointerMove({point, event}) {
            if (event.pointerId !== refs.get('pointer')) return
            send({type: 'POINTER_MOVE', point, t: event.timeStamp, shift: event.shiftKey})
          },
          onPointerUp({event}) {
            if (event.type === 'contextmenu' || event.pointerId === refs.get('pointer')) {
              send(
                event.type === 'pointerup'
                  ? {type: 'POINTER_UP', t: event.timeStamp, shift: event.shiftKey}
                  : {type: 'ESCAPE'},
              )
            }
          },
        })
        return () => {
          untrackPointer()
          restoreSelection()
        }
      },
      trackKeys({scope, send}) {
        const doc = scope.getDoc()
        const shift = (event: KeyboardEvent) => {
          if (event.key === 'Shift' && !event.repeat) send({type: 'SHIFT.SET', shift: event.shiftKey})
        }
        const down = addDomEvent(
          doc,
          'keydown',
          (event) => {
            if (event.key !== 'Escape') {
              shift(event)
              return
            }
            event.preventDefault()
            event.stopPropagation()
            send({type: 'ESCAPE'})
          },
          true,
        )
        const up = addDomEvent(doc, 'keyup', shift, true)
        return () => {
          down()
          up()
        }
      },
      springBend({context, scope, send}) {
        const bend = context.get('bend')
        const panel = dom.getPanelEl(scope)
        const ms = panel ? readMs(panel) : 0
        const clock = scope.getWin().performance
        const started = clock.now()
        let cancel = raf(step)
        function step() {
          const progress = ms > 0 ? (clock.now() - started) / ms : 1
          if (!bend || progress >= 1) {
            send({type: 'SPRUNG'})
            return
          }
          context.set('bend', {...bend, depth: bend.depth * (1 - springAt(progress))})
          cancel = raf(step)
        }
        return () => cancel()
      },
      waitForHold({scope, send}) {
        const win = scope.getWin()
        const timer = win.setTimeout(() => send({type: 'HOLD'}), HOLD_MS)
        return () => win.clearTimeout(timer)
      },
    },
    actions: {
      clearDrag({context, refs}) {
        context.set('drag', null)
        context.set('shift', false)
        refs.set('pointer', null)
      },
      clearBend({context}) {
        context.set('bend', null)
      },
      setDrag(params) {
        const {context, event, refs, scope, prop} = params
        if (event.type !== 'POINTER_DOWN') return
        const {from, point, t, pointer, shift} = event
        const {open, value, viewport, launcher} = dragInputs(params)
        const launcherEl = from === 'tab' ? dom.getTabEl(scope) : dom.getLauncherEl(scope)
        const panelEl =
          open && !prop('sheet') && (from === 'header' || prop('dockAllowed')) ? dom.getPanelEl(scope) : null
        const panel = panelEl ? dom.measureBox(panelEl) : null
        const box = launcherEl ? dom.measureBox(launcherEl) : spotBox({spot: readHome(value).spot, viewport, launcher})
        refs.set('pointer', pointer)
        context.set('shift', shift)
        context.set('drag', startDrag({from, point, t, launcher: box, panel}))
      },
      moveDrag(params) {
        const {event, context} = params
        if (event.type !== 'POINTER_MOVE') return
        const drag = nextDrag(params)
        context.set('shift', event.shift)
        context.set('drag', drag)
        context.set('bend', drag && !prefersReduced(params) ? pullBend(drag, dragInputs(params).value) : null)
      },
      setShift(params) {
        const {event, context} = params
        if (event.type !== 'SHIFT.SET') return
        const drag = nextDrag(params)
        context.set('shift', event.shift)
        if (drag !== context.get('drag')) context.set('drag', drag)
      },
      snoozeCorner(params) {
        const {context} = params
        const drag = context.get('drag')
        if (drag) context.set('drag', {...drag, snoozed: cornerAtDrag(params, drag, context.get('shift'))})
      },
      setLauncherSize({context, event}) {
        if (event.type === 'LAUNCHER.RESIZE') context.set('launcherSize', event.size)
      },
      release(params) {
        const {context, event, refs, prop} = params
        const drag = context.get('drag')
        if (!drag?.moved || event.type !== 'POINTER_UP') return
        const inputs = dragInputs(params)
        const {value, path} = releasePlace({
          ...inputs,
          drag,
          throwPlays: !prefersReduced(params),
          magnetic: prop('magnetic') || event.shift,
          t: event.t,
        })
        if (!isEqual(value, context.get('value'))) setNext(params, value)
        if (!path.length) return
        const end = spotBox({spot: readHome(value).spot, viewport: inputs.viewport, launcher: inputs.launcher})
        const start = {x: drag.box.left + drag.launcher.x, y: drag.box.top + drag.launcher.y}
        refs.set(
          'path',
          [start, ...path].map(({x, y}) => ({x: x - end.left, y: y - end.top})),
        )
      },
      invokeOnValueChangeEnd({refs, prop}) {
        const value = refs.get('next')
        if (value) prop('onValueChangeEnd')?.({value})
        refs.set('next', null)
      },
      playThrow({refs, scope}) {
        const path = refs.get('path')
        refs.set('path', [])
        if (!path.length) return
        const frames = path.map(({x, y}) => ({transform: `translate(${x}px, ${y}px)`}))
        const element = dom.getLauncherEl(scope)
        if (element)
          refs.set(
            'throwing',
            element.animate([...frames, {transform: 'none'}], {
              id: dom.THROW_ANIMATION,
              duration: frames.length * FRAME_MS,
            }),
          )
      },
      cancelThrow({refs}) {
        refs.get('throwing')?.cancel()
        refs.set('throwing', null)
      },
      clearClick({refs}) {
        refs.get('clearClick')?.()
        refs.set('clearClick', null)
      },
      suppressClick({context, scope, refs}) {
        if (!context.get('drag')?.moved) return
        const win = scope.getWin()
        const stop = addDomEvent(
          win,
          'click',
          (event) => {
            const path = event.composedPath()
            if (!path.some((part) => part === dom.getLauncherEl(scope) || part === dom.getTabEl(scope))) return
            event.preventDefault()
            event.stopImmediatePropagation()
            clear()
          },
          true,
        )
        const cancelFrame = raf(() => clear())
        function clear() {
          stop()
          cancelFrame()
          refs.set('clearClick', null)
        }
        refs.get('clearClick')?.()
        refs.set('clearClick', clear)
      },
      setValue(params) {
        if (params.event.type === 'VALUE.SET') setNext(params, params.event.value)
      },
      nudge(params) {
        const {event, context} = params
        if (event.type !== 'NUDGE') return
        const {viewport} = dragInputs(params)
        const mascot = mascotBox({spot: readHome(context.get('value')).spot, viewport})
        setSpot(
          params,
          pointSpot({box: {...mascot, left: mascot.left + event.dx, top: mascot.top + event.dy}, viewport}),
        )
      },
      pin(params) {
        if (params.event.type === 'PIN') setSpot(params, {kind: 'corner', corner: params.event.corner})
      },
      reset(params) {
        setNext(params, params.prop('seed'))
      },
    },
  },
})

export {machine}
