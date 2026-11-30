import {useReducer} from 'react'
import {GREETING, type Message, type Pickable} from './demo-data'

type DemoState = {
  picking: boolean
  grabbed: Pickable | null
  patched: boolean
  done: boolean
  messages: Message[]
  round: number
}

type Action =
  | {type: 'arm'; on: boolean}
  | {type: 'grab'; pickable: Pickable}
  | {type: 'ungrab'}
  | {type: 'send'; message: Message}
  | {type: 'push'; message: Message}
  | {type: 'patch'}
  | {type: 'reset'}

const initial: DemoState = {picking: false, grabbed: null, patched: false, done: false, messages: [GREETING], round: 0}

function reducer(state: DemoState, action: Action): DemoState {
  switch (action.type) {
    case 'arm':
      return {...state, picking: action.on}
    case 'grab':
      return {...state, picking: false, grabbed: action.pickable}
    case 'ungrab':
      return {...state, grabbed: null}
    case 'send':
      return {
        ...state,
        picking: false,
        grabbed: null,
        patched: false,
        done: false,
        messages: [...state.messages, action.message],
      }
    case 'push':
      return {
        ...state,
        done: action.message.kind === 'result' ? true : state.done,
        messages: [...state.messages, action.message],
      }
    case 'patch':
      return {...state, patched: true}
    case 'reset':
      return {...initial, round: state.round + 1}
  }
}

export function useDemo() {
  return useReducer(reducer, initial)
}
