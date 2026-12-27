import type {PanelState} from '@conciv/frontend-plugin-api'

export const DEVTOOLS = ['router', 'query', 'unified'] as const

export type Devtool = (typeof DEVTOOLS)[number]

export type Tab = 'router' | 'query'

export const TABS: Record<Devtool, readonly Tab[]> = {
  router: ['router'],
  query: ['query'],
  unified: ['router', 'query'],
}

export type Tabs = Readonly<Record<Tab, PanelState>>

function isShown(state: PanelState): boolean {
  return state === 'open' || state === 'visible'
}

export function listedTabs(id: Devtool, tabs: Tabs): readonly Tab[] {
  const listed = TABS[id].filter((tab) => isShown(tabs[tab]))
  return listed.length > 0 ? listed : TABS[id]
}

export const SAVED = ['untouched', 'visible', 'hidden'] as const

export type Saved = (typeof SAVED)[number]

type ButtonState = Saved | 'animating'

export type Buttons<Value> = Readonly<Record<Devtool, Value>>

export type State = {readonly buttons: Buttons<ButtonState>}

export type Event =
  | {readonly type: 'loaded'; readonly buttons: Buttons<Saved>}
  | {
      readonly type: 'observed'
      readonly present: readonly Devtool[]
      readonly tabs: Tabs
      readonly reduced: boolean
    }
  | {readonly type: 'landed'; readonly id: Devtool}
  | {readonly type: 'flight.failed'; readonly id: Devtool}
  | {readonly type: 'show'; readonly id: Devtool}
  | {readonly type: 'hide'; readonly id: Devtool}

export type Action =
  | {readonly type: 'fly'; readonly id: Devtool}
  | {readonly type: 'cancel'; readonly id: Devtool}
  | {readonly type: 'hide'; readonly id: Devtool}
  | {readonly type: 'show'; readonly id: Devtool}
  | {readonly type: 'toast'; readonly id: Devtool}
  | {readonly type: 'persist'; readonly id: Devtool; readonly saved: Saved}

type Step = {readonly state: State; readonly effects: readonly Action[]}

export const unseen: Buttons<Saved> = {router: 'untouched', query: 'untouched', unified: 'untouched'}

export const initial: State = {buttons: unseen}

export function transitionFlight(state: State, event: Event): Step {
  if (event.type === 'loaded')
    return DEVTOOLS.reduce<Step>((step, id) => joinStep(step, loadButton(step.state, id, event.buttons[id])), {
      state,
      effects: [],
    })
  if (event.type === 'observed') return observeButtons(state, event)
  return moveOrIdle(state, event)
}

type Observed = Extract<Event, {readonly type: 'observed'}>

type ButtonEvent =
  | {readonly type: 'ready'; readonly id: Devtool; readonly reduced: boolean}
  | {readonly type: 'closed'; readonly id: Devtool}
  | {readonly type: 'lost'; readonly id: Devtool}
  | Extract<Event, {readonly id: Devtool}>

function observeButtons(state: State, event: Observed): Step {
  const answers = DEVTOOLS.filter((id) => event.present.includes(id) && state.buttons[id] !== 'animating').map<Action>(
    (id) => ({type: isHiding(state.buttons[id]) ? 'hide' : 'show', id}),
  )
  return DEVTOOLS.reduce<Step>((step, id) => joinStep(step, moveOrIdle(step.state, seeButton(event, id))), {
    state,
    effects: answers,
  })
}

function seeButton(event: Observed, id: Devtool): ButtonEvent {
  if (!event.present.includes(id)) return {type: 'lost', id}
  return TABS[id].some((tab) => isShown(event.tabs[tab]))
    ? {type: 'ready', id, reduced: event.reduced}
    : {type: 'closed', id}
}

function moveOrIdle(state: State, event: ButtonEvent): Step {
  return ACTS_FROM[event.type](state.buttons[event.id]) ? moveButton(state, event) : idle(state)
}

const ACTS_FROM: Record<ButtonEvent['type'], (button: ButtonState) => boolean> = {
  ready: (button) => button === 'untouched',
  closed: (button) => button === 'animating',
  lost: (button) => button === 'animating',
  landed: (button) => button === 'animating',
  'flight.failed': (button) => button === 'animating',
  show: (button) => button !== 'visible',
  hide: (button) => button !== 'hidden',
}

function moveButton(state: State, event: ButtonEvent): Step {
  switch (event.type) {
    case 'ready':
      return event.reduced ? land(state, event.id) : startFlight(state, event.id)
    case 'closed':
      return joinStep({state, effects: [{type: 'cancel', id: event.id}]}, land(state, event.id))
    case 'lost':
      return loseFlight(state, event.id)
    case 'landed':
    case 'flight.failed':
      return land(state, event.id)
    case 'show':
      return chooseButton(state, event.id, 'visible')
    case 'hide':
      return chooseButton(state, event.id, 'hidden')
  }
}

function startFlight(state: State, id: Devtool): Step {
  return {
    state: withButton(state, id, 'animating'),
    effects: [{type: 'fly', id}],
  }
}

function land(state: State, id: Devtool): Step {
  return {
    state: withButton(state, id, 'hidden'),
    effects: [
      {type: 'hide', id},
      {type: 'toast', id},
      {type: 'persist', id, saved: 'hidden'},
    ],
  }
}

function loseFlight(state: State, id: Devtool): Step {
  return {
    state: withButton(state, id, 'untouched'),
    effects: [
      {type: 'cancel', id},
      {type: 'show', id},
    ],
  }
}

function chooseButton(state: State, id: Devtool, choice: 'visible' | 'hidden'): Step {
  const cancel: Action[] = state.buttons[id] === 'animating' ? [{type: 'cancel', id}] : []
  return {
    state: withButton(state, id, choice),
    effects: [...cancel, {type: choice === 'visible' ? 'show' : 'hide', id}, {type: 'persist', id, saved: choice}],
  }
}

function loadButton(state: State, id: Devtool, saved: Saved): Step {
  const current = state.buttons[id]
  if (saveButton(current) === saved) return idle(state)
  const cancel: Action[] = current === 'animating' ? [{type: 'cancel', id}] : []
  const toggle: Action[] = saved === 'hidden' ? [{type: 'hide', id}] : isHiding(current) ? [{type: 'show', id}] : []
  return {state: withButton(state, id, saved), effects: [...cancel, ...toggle]}
}

export function isHiding(button: ButtonState): boolean {
  return button === 'animating' || button === 'hidden'
}

function saveButton(button: ButtonState): Saved {
  return button === 'animating' ? 'untouched' : button
}

function withButton(state: State, id: Devtool, button: ButtonState): State {
  return {buttons: {...state.buttons, [id]: button}}
}

function idle(state: State): Step {
  return {state, effects: []}
}

function joinStep(previous: Step, next: Step): Step {
  return {state: next.state, effects: [...previous.effects, ...next.effects]}
}
