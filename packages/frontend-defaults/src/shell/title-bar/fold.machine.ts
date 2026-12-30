import {clamp} from 'es-toolkit'
import * as dom from './fold.dom.js'
import type {FoldSchema} from './fold.types.js'
import {MIN_DELAY} from '@conciv/types/min-delay'
import type {ReaderScroll} from '@conciv/ui-kit-chat'
import {createMachine, type Params} from '@zag-js/core'
import {resizeObserverBorderBox} from '@zag-js/dom-query'

const SETTLE_MS = 300
const FRAME_MS = 1000 / 60
const INTENT_MS = MIN_DELAY.ms
const PAUSE_MS = 160
const GRACE_MS = 100
const CLICK_SLOP = 3
const EASE_STEPS = 24
const ROOMY_WIDTH = 440
const STATUS_WIDTH = 400
const IDLE_READER: ReaderScroll = {travel: 0, direction: null, scrolling: false}

type FoldParams = Params<FoldSchema>

function alongCurve(from: number, to: number, at: number): number {
  const rest = 1 - at
  return 3 * rest * rest * at * from + 3 * rest * at * at * to + at * at * at
}

function timeToCover(ease: dom.FoldEase, distance: number): number {
  if (distance <= 0) return 0
  const [x1, y1, x2, y2] = ease
  let before = 0
  let after = 1
  for (let step = 0; step < EASE_STEPS; step += 1) {
    const middle = (before + after) / 2
    if (alongCurve(y1, y2, middle) < distance) before = middle
    else after = middle
  }
  return alongCurve(x1, x2, (before + after) / 2)
}

function readTravel({event}: FoldParams): number {
  return event.type === 'TRAVEL' ? event.delta : 0
}

function readReader({prop}: Pick<FoldParams, 'prop'>): ReaderScroll {
  return prop('scroll')?.reader() ?? IDLE_READER
}

function followNewScroll(params: FoldParams): boolean {
  const {prop, refs, send} = params
  const scroll = prop('scroll')
  if (scroll === refs.get('scroll')) return false
  refs.set('scroll', scroll)
  refs.set('travel', readReader(params).travel)
  send({type: 'RESET'})
  return true
}

function isFree(params: FoldParams): boolean {
  const {prop, context} = params
  return (
    prop('scroll') !== undefined &&
    readTravel(params) > 0 &&
    !context.get('focusInside') &&
    context.get('holds').length === 0
  )
}

function pointerStays({context, event}: FoldParams): boolean {
  return event.type !== 'POINTER_LEAVE' && context.get('pointerInside')
}

function focusStays({context, event}: FoldParams): boolean {
  return event.type !== 'FOCUS_OUT' && context.get('focusInside')
}

function holdStays({context, event}: FoldParams): boolean {
  return context.get('holds').some((source) => event.type !== 'RELEASE' || source !== event.source)
}

function wait(params: FoldParams, timer: {ms: number; done: 'GRACE_DONE' | 'INTENT_DONE' | 'PAUSE_DONE'}) {
  const win = params.scope.getWin()
  const id = win.setTimeout(() => params.send({type: timer.done}), timer.ms)
  return () => win.clearTimeout(id)
}

const machine = createMachine<FoldSchema>({
  initialState: () => 'open',
  context({bindable}) {
    return {
      fold: bindable(() => ({defaultValue: 0})),
      rest: bindable(() => ({defaultValue: 0})),
      motion: bindable(() => ({defaultValue: SETTLE_MS})),
      holds: bindable<string[]>(() => ({defaultValue: []})),
      pointerInside: bindable(() => ({defaultValue: false})),
      focusInside: bindable(() => ({defaultValue: false})),
      roomy: bindable(() => ({defaultValue: true})),
      statusShown: bindable(() => ({defaultValue: true})),
    }
  },
  refs: ({prop}) => ({
    scroll: prop('scroll'),
    travel: readReader({prop}).travel,
    reach: 0,
    ease: dom.LINEAR_EASE,
    pressedAt: null,
  }),
  effects: ['trackRoomy'],
  watch(params) {
    const {track, refs, send} = params
    track([() => params.prop('generation')], () => followNewScroll(params))
    track([() => readReader(params).travel], () => {
      if (followNewScroll(params)) return
      const travel = readReader(params).travel
      const delta = travel - refs.get('travel')
      refs.set('travel', travel)
      if (delta !== 0) send({type: 'TRAVEL', delta})
    })
    track([() => readReader(params).scrolling], () => {
      if (!followNewScroll(params) && !readReader(params).scrolling) send({type: 'SCROLL_END'})
    })
  },
  on: {
    RESET: {target: 'open', actions: ['clearFold']},
    CLICK: {guard: 'isClick', target: 'open', actions: ['clearFold']},
    PRESS: {actions: ['setPressed']},
    HOLD: {actions: ['addHold']},
    RELEASE: {actions: ['removeHold']},
    RESIZE: {actions: ['setRoomy']},
    POINTER_ENTER: {actions: ['setPointer']},
    POINTER_LEAVE: {actions: ['setPointer']},
    FOCUS_IN: {actions: ['setFocus']},
    FOCUS_OUT: {actions: ['setFocus']},
  },
  states: {
    open: {
      on: {
        TRAVEL: {guard: 'canFold', target: 'following', actions: ['measureReach', 'applyTravel']},
      },
    },
    following: {
      on: {
        TRAVEL: [
          {guard: 'isBackward', target: 'open', actions: ['clearFold']},
          {guard: 'canFold', actions: ['applyTravel']},
        ],
        SCROLL_END: {target: 'settling'},
        POINTER_ENTER: {target: 'aiming', actions: ['setPointer']},
        FOCUS_IN: {target: 'peeking', actions: ['setFocus', 'rememberFold', 'peek']},
        HOLD: {target: 'peeking', actions: ['addHold', 'rememberFold', 'peek']},
      },
    },
    settling: {
      effects: ['waitForGrace'],
      on: {
        GRACE_DONE: [
          {guard: 'foldsForward', target: 'folded', actions: ['foldFully']},
          {target: 'open', actions: ['clearFold']},
        ],
        TRAVEL: [
          {guard: 'isBackward', target: 'open', actions: ['clearFold']},
          {guard: 'canFold', target: 'following', actions: ['measureReach', 'applyTravel']},
        ],
        POINTER_ENTER: {target: 'aiming', actions: ['setPointer']},
        FOCUS_IN: {target: 'peeking', actions: ['setFocus', 'rememberFold', 'peek']},
        HOLD: {target: 'peeking', actions: ['addHold', 'rememberFold', 'peek']},
      },
    },
    folded: {
      on: {
        TRAVEL: {guard: 'isBackward', target: 'open', actions: ['clearFold']},
        POINTER_ENTER: {target: 'aiming', actions: ['setPointer']},
        FOCUS_IN: {target: 'peeking', actions: ['setFocus', 'rememberFold', 'peek']},
        HOLD: {target: 'peeking', actions: ['addHold', 'rememberFold', 'peek']},
      },
    },
    aiming: {
      effects: ['waitForIntent'],
      on: {
        INTENT_DONE: {target: 'peeking', actions: ['rememberFold', 'peek']},
        POINTER_LEAVE: {target: 'settling', actions: ['setPointer']},
        PRESS: {target: 'settling', actions: ['setPressed']},
        TRAVEL: [
          {guard: 'isBackward', target: 'open', actions: ['clearFold']},
          {guard: 'canFold', actions: ['applyTravel']},
        ],
        FOCUS_IN: {target: 'peeking', actions: ['setFocus', 'rememberFold', 'peek']},
        HOLD: {target: 'peeking', actions: ['addHold', 'rememberFold', 'peek']},
      },
    },
    peeking: {
      on: {
        TRAVEL: {guard: 'isBackward', target: 'open', actions: ['clearFold']},
        POINTER_LEAVE: [{guard: 'letsGo', target: 'leaving', actions: ['setPointer']}, {actions: ['setPointer']}],
        FOCUS_OUT: [{guard: 'letsGo', target: 'leaving', actions: ['setFocus']}, {actions: ['setFocus']}],
        RELEASE: [{guard: 'letsGo', target: 'leaving', actions: ['removeHold']}, {actions: ['removeHold']}],
      },
    },
    leaving: {
      effects: ['waitForPause'],
      on: {
        PAUSE_DONE: [
          {guard: 'restsFolded', target: 'folded', actions: ['restoreFold']},
          {guard: 'restsOpen', target: 'open', actions: ['restoreFold']},
          {target: 'settling', actions: ['restoreFold']},
        ],
        TRAVEL: {guard: 'isBackward', target: 'open', actions: ['clearFold']},
        POINTER_ENTER: {target: 'peeking', actions: ['setPointer']},
        FOCUS_IN: {target: 'peeking', actions: ['setFocus']},
        HOLD: {target: 'peeking', actions: ['addHold']},
      },
    },
  },
  implementations: {
    guards: {
      canFold: isFree,
      isBackward: (params) => readTravel(params) < 0,
      isClick({event, refs}) {
        if (event.type !== 'CLICK') return false
        if (event.keyboard) return true
        const pressedAt = refs.get('pressedAt')
        return pressedAt !== null && Math.hypot(event.point.x - pressedAt.x, event.point.y - pressedAt.y) < CLICK_SLOP
      },
      foldsForward({context, prop}) {
        const fold = context.get('fold')
        return fold >= 1 || (fold > 0 && readReader({prop}).direction === 'forward')
      },
      letsGo: (params) => !pointerStays(params) && !focusStays(params) && !holdStays(params),
      restsFolded: ({context}) => context.get('rest') >= 1,
      restsOpen: ({context}) => context.get('rest') <= 0,
    },
    effects: {
      trackRoomy({scope, send}) {
        const root = dom.getRootEl(scope)
        if (!root) return
        return resizeObserverBorderBox.observe(root, (entry) => {
          const width = entry.borderBoxSize[0]?.inlineSize ?? root.offsetWidth
          send({type: 'RESIZE', roomy: width >= ROOMY_WIDTH, statusShown: width > STATUS_WIDTH})
        })
      },
      waitForGrace: (params) => wait(params, {ms: GRACE_MS, done: 'GRACE_DONE'}),
      waitForIntent: (params) => wait(params, {ms: INTENT_MS, done: 'INTENT_DONE'}),
      waitForPause: (params) => wait(params, {ms: PAUSE_MS, done: 'PAUSE_DONE'}),
    },
    actions: {
      measureReach({refs, scope}) {
        refs.set('reach', dom.readReach(scope))
        refs.set('ease', dom.readFoldEase(scope))
      },
      applyTravel(params) {
        const {context, refs} = params
        const reach = refs.get('reach')
        if (reach <= 0) return
        const fold = context.get('fold')
        const next = clamp(fold + readTravel(params) / reach, 0, 1)
        const distance = Math.abs(next - fold)
        const settleTakes = timeToCover(refs.get('ease'), distance) * SETTLE_MS
        context.set('motion', settleTakes < FRAME_MS ? 0 : Math.round(distance * SETTLE_MS))
        context.set('fold', next)
      },
      clearFold({context}) {
        context.set('motion', SETTLE_MS)
        context.set('fold', 0)
        context.set('rest', 0)
      },
      foldFully({context}) {
        context.set('motion', SETTLE_MS)
        context.set('fold', 1)
      },
      rememberFold({context}) {
        context.set('rest', context.get('fold'))
      },
      peek({context}) {
        context.set('motion', SETTLE_MS)
        context.set('fold', 0)
      },
      restoreFold({context}) {
        context.set('motion', SETTLE_MS)
        context.set('fold', context.get('rest'))
      },
      addHold({context, event}) {
        if (event.type === 'HOLD' && !context.get('holds').includes(event.source))
          context.set('holds', [...context.get('holds'), event.source])
      },
      removeHold({context, event}) {
        if (event.type === 'RELEASE')
          context.set(
            'holds',
            context.get('holds').filter((source) => source !== event.source),
          )
      },
      setPointer({context, event}) {
        context.set('pointerInside', event.type === 'POINTER_ENTER')
      },
      setFocus({context, event}) {
        context.set('focusInside', event.type === 'FOCUS_IN')
      },
      setPressed({refs, event}) {
        if (event.type === 'PRESS') refs.set('pressedAt', event.point)
      },
      setRoomy({context, event}) {
        if (event.type !== 'RESIZE') return
        context.set('roomy', event.roomy)
        context.set('statusShown', event.statusShown)
      },
    },
  },
})

export {machine}
