import {describe, expect, it} from 'vitest'
import {FlightMachine} from '../../src/devtools-flight-machine.js'

describe('a TanStack devtools button flies into its tab once per project', () => {
  it.each<[string, FlightMachine.Event[], Partial<FlightMachine.State['phases']>, FlightMachine.Action[]]>([
    [
      'the button is on the page and the tab is in the open widget: it hides as its logo flies',
      [
        {type: 'found', id: 'router'},
        {type: 'ready', id: 'router', reduced: false},
      ],
      {router: 'flying'},
      [
        {type: 'hide', id: 'router'},
        {type: 'fly', id: 'router'},
      ],
    ],
    [
      'the flight lands: the button hides, the toast shows, the project remembers',
      [
        {type: 'found', id: 'router'},
        {type: 'ready', id: 'router', reduced: false},
        {type: 'landed', id: 'router'},
      ],
      {router: 'hidden'},
      [
        {type: 'hide', id: 'router'},
        {type: 'fly', id: 'router'},
        {type: 'hide', id: 'router'},
        {type: 'toast', id: 'router'},
        {type: 'persist', flown: ['router'], hidden: ['router']},
      ],
    ],
    [
      'the user prefers reduced motion: no flight, hidden at once',
      [
        {type: 'found', id: 'query'},
        {type: 'ready', id: 'query', reduced: true},
      ],
      {query: 'hidden'},
      [
        {type: 'hide', id: 'query'},
        {type: 'toast', id: 'query'},
        {type: 'persist', flown: ['query'], hidden: ['query']},
      ],
    ],
    [
      'the button mounts after the widget is open: it flies when it appears',
      [
        {type: 'ready', id: 'query', reduced: false},
        {type: 'found', id: 'query'},
      ],
      {query: 'flying'},
      [
        {type: 'hide', id: 'query'},
        {type: 'fly', id: 'query'},
      ],
    ],
    ['the widget is closed: the button waits', [{type: 'found', id: 'router'}], {router: 'waiting'}, []],
    [
      'the widget closes mid-flight: the flight stops and still lands hidden with one toast',
      [
        {type: 'found', id: 'router'},
        {type: 'ready', id: 'router', reduced: false},
        {type: 'closed'},
        {type: 'landed', id: 'router'},
      ],
      {router: 'hidden'},
      [
        {type: 'hide', id: 'router'},
        {type: 'fly', id: 'router'},
        {type: 'cancel', id: 'router'},
        {type: 'hide', id: 'router'},
        {type: 'toast', id: 'router'},
        {type: 'persist', flown: ['router'], hidden: ['router']},
      ],
    ],
    [
      'the project already flew and hid it: hidden again, no flight, no toast',
      [
        {type: 'loaded', flown: ['router'], hidden: ['router']},
        {type: 'found', id: 'router'},
      ],
      {router: 'hidden'},
      [{type: 'hide', id: 'router'}],
    ],
    [
      'the project flew it and the user brought it back: it stays',
      [
        {type: 'loaded', flown: ['router'], hidden: []},
        {type: 'found', id: 'router'},
      ],
      {router: 'shown'},
      [],
    ],
    [
      'the toast action brings the button back',
      [
        {type: 'loaded', flown: ['query'], hidden: ['query']},
        {type: 'restore', id: 'query'},
      ],
      {query: 'shown'},
      [
        {type: 'hide', id: 'query'},
        {type: 'show', id: 'query'},
        {type: 'persist', flown: ['query'], hidden: []},
      ],
    ],
    [
      'the unified button flies and lands with one toast',
      [
        {type: 'found', id: 'unified'},
        {type: 'ready', id: 'unified', reduced: false},
        {type: 'landed', id: 'unified'},
      ],
      {unified: 'hidden'},
      [
        {type: 'hide', id: 'unified'},
        {type: 'fly', id: 'unified'},
        {type: 'hide', id: 'unified'},
        {type: 'toast', id: 'unified'},
        {type: 'persist', flown: ['unified'], hidden: ['unified']},
      ],
    ],
    [
      'the button leaves the page mid-flight: the flight stops, the style lets it go and nothing is remembered',
      [
        {type: 'found', id: 'router'},
        {type: 'ready', id: 'router', reduced: false},
        {type: 'lost', id: 'router'},
        {type: 'landed', id: 'router'},
      ],
      {router: 'absent'},
      [
        {type: 'hide', id: 'router'},
        {type: 'fly', id: 'router'},
        {type: 'cancel', id: 'router'},
        {type: 'show', id: 'router'},
      ],
    ],
    [
      'the stored flags arrive mid-flight: the flight stops and the button shows again',
      [
        {type: 'found', id: 'router'},
        {type: 'ready', id: 'router', reduced: false},
        {type: 'loaded', flown: ['router'], hidden: []},
      ],
      {router: 'shown'},
      [
        {type: 'hide', id: 'router'},
        {type: 'fly', id: 'router'},
        {type: 'cancel', id: 'router'},
        {type: 'show', id: 'router'},
      ],
    ],
    [
      'the stored flags say shown while the button is hidden: it comes back',
      [
        {type: 'loaded', flown: ['query'], hidden: ['query']},
        {type: 'loaded', flown: ['query'], hidden: []},
      ],
      {query: 'shown'},
      [
        {type: 'hide', id: 'query'},
        {type: 'show', id: 'query'},
      ],
    ],
  ])('%s', (_name, events, expectedPhases, expectedEffects) => {
    const folded = events.reduce<{state: FlightMachine.State; effects: FlightMachine.Action[]}>(
      (previous, event) => {
        const next = FlightMachine.transitionFlight(previous.state, event)
        return {state: next.state, effects: [...previous.effects, ...next.effects]}
      },
      {state: FlightMachine.initial, effects: []},
    )
    expect(folded.state.phases).toEqual({...FlightMachine.initial.phases, ...expectedPhases})
    expect(folded.effects).toEqual(expectedEffects)
  })
})
