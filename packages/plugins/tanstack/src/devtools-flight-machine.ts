export * as FlightMachine from './devtools-flight-machine.js'

export const DEVTOOLS = ['router', 'query', 'unified'] as const

export type Devtool = (typeof DEVTOOLS)[number]

export type Phase = 'absent' | 'waiting' | 'flying' | 'hidden' | 'shown'

export type State = {
  readonly phases: Readonly<Record<Devtool, Phase>>
  readonly open: Readonly<Partial<Record<Devtool, {readonly reduced: boolean}>>>
}

export type Stored = {readonly flown: readonly Devtool[]; readonly hidden: readonly Devtool[]}

export type Event =
  | ({readonly type: 'loaded'} & Stored)
  | {readonly type: 'found'; readonly id: Devtool}
  | {readonly type: 'lost'; readonly id: Devtool}
  | {readonly type: 'ready'; readonly id: Devtool; readonly reduced: boolean}
  | {readonly type: 'closed'}
  | {readonly type: 'landed'; readonly id: Devtool}
  | {readonly type: 'restore'; readonly id: Devtool}

export type Action =
  | {readonly type: 'fly'; readonly id: Devtool}
  | {readonly type: 'cancel'; readonly id: Devtool}
  | {readonly type: 'hide'; readonly id: Devtool}
  | {readonly type: 'show'; readonly id: Devtool}
  | {readonly type: 'toast'; readonly id: Devtool}
  | {readonly type: 'persist'; readonly flown: Devtool[]; readonly hidden: Devtool[]}

type Step = {readonly state: State; readonly effects: readonly Action[]}

export const initial: State = {phases: {router: 'absent', query: 'absent', unified: 'absent'}, open: {}}

export function transitionFlight(state: State, event: Event): Step {
  switch (event.type) {
    case 'loaded':
      return DEVTOOLS.reduce<Step>((step, id) => joinStep(step, loadDevtool(step.state, id, event)), {
        state,
        effects: [],
      })
    case 'found':
      return state.phases[event.id] === 'absent' ? launch(withPhase(state, event.id, 'waiting'), event.id) : idle(state)
    case 'lost':
      return loseDevtool(state, event.id)
    case 'ready':
      return launch({...state, open: {...state.open, [event.id]: {reduced: event.reduced}}}, event.id)
    case 'closed':
      return {
        state: {...state, open: {}},
        effects: DEVTOOLS.filter((id) => state.phases[id] === 'flying').map((id) => ({type: 'cancel', id})),
      }
    case 'landed':
      return state.phases[event.id] === 'flying' ? land(state, event.id) : idle(state)
    case 'restore':
      return state.phases[event.id] === 'hidden' ? restoreDevtool(state, event.id) : idle(state)
  }
}

function launch(state: State, id: Devtool): Step {
  const open = state.open[id]
  if (state.phases[id] !== 'waiting' || open === undefined) return idle(state)
  if (open.reduced) return land(state, id)
  return {
    state: withPhase(state, id, 'flying'),
    effects: [
      {type: 'hide', id},
      {type: 'fly', id},
    ],
  }
}

function land(state: State, id: Devtool): Step {
  const next = withPhase(state, id, 'hidden')
  return {state: next, effects: [{type: 'hide', id}, {type: 'toast', id}, persist(next)]}
}

function loseDevtool(state: State, id: Devtool): Step {
  const phase = state.phases[id]
  if (phase === 'flying')
    return {
      state: withPhase(state, id, 'absent'),
      effects: [
        {type: 'cancel', id},
        {type: 'show', id},
      ],
    }
  return phase === 'waiting' ? idle(withPhase(state, id, 'absent')) : idle(state)
}

function restoreDevtool(state: State, id: Devtool): Step {
  const next = withPhase(state, id, 'shown')
  return {state: next, effects: [{type: 'show', id}, persist(next)]}
}

function loadDevtool(state: State, id: Devtool, stored: Stored): Step {
  const phase = state.phases[id]
  const target = readStoredPhase(id, stored)
  if (target === null || target === phase) return idle(state)
  const cancel: Action[] = phase === 'flying' ? [{type: 'cancel', id}] : []
  const toggle: Action[] = target === 'hidden' ? [{type: 'hide', id}] : isHiding(phase) ? [{type: 'show', id}] : []
  return {state: withPhase(state, id, target), effects: [...cancel, ...toggle]}
}

export function isHiding(phase: Phase): boolean {
  return phase === 'flying' || phase === 'hidden'
}

function readStoredPhase(id: Devtool, stored: Stored): Phase | null {
  if (stored.hidden.includes(id)) return 'hidden'
  return stored.flown.includes(id) ? 'shown' : null
}

function persist(state: State): Action {
  return {
    type: 'persist',
    flown: DEVTOOLS.filter((id) => state.phases[id] === 'hidden' || state.phases[id] === 'shown'),
    hidden: DEVTOOLS.filter((id) => state.phases[id] === 'hidden'),
  }
}

function withPhase(state: State, id: Devtool, phase: Phase): State {
  return {...state, phases: {...state.phases, [id]: phase}}
}

function idle(state: State): Step {
  return {state, effects: []}
}

function joinStep(previous: Step, next: Step): Step {
  return {state: next.state, effects: [...previous.effects, ...next.effects]}
}
