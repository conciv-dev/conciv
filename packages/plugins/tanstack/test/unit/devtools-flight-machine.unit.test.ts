import {describe, expect, it} from 'vitest'
import {FlightMachine} from '../../src/devtools-flight-machine.js'

describe('a TanStack devtools button flies into its tab once per project', () => {
  const saved = (
    buttons: Partial<FlightMachine.Buttons<FlightMachine.Saved>>,
  ): FlightMachine.Buttons<FlightMachine.Saved> => ({
    router: 'untouched',
    query: 'untouched',
    unified: 'untouched',
    ...buttons,
  })

  it.each<[string, FlightMachine.Event[], Partial<FlightMachine.State['buttons']>, FlightMachine.Action[]]>([
    [
      'the button is on the page and its tab is listed: it hides as its logo flies',
      [{type: 'ready', id: 'router', reduced: false}],
      {router: 'animating'},
      [
        {type: 'fly', id: 'router'},
        {type: 'hide', id: 'router'},
      ],
    ],
    [
      'the flight lands: the button hides, the toast shows, the project remembers',
      [
        {type: 'ready', id: 'router', reduced: false},
        {type: 'ready', id: 'router', reduced: false},
        {type: 'landed', id: 'router'},
      ],
      {router: 'hidden'},
      [
        {type: 'fly', id: 'router'},
        {type: 'hide', id: 'router'},
        {type: 'hide', id: 'router'},
        {type: 'toast', id: 'router'},
        {type: 'persist', buttons: saved({router: 'hidden'})},
      ],
    ],
    [
      'the user prefers reduced motion: no flight, hidden at once',
      [{type: 'ready', id: 'query', reduced: true}],
      {query: 'hidden'},
      [
        {type: 'hide', id: 'query'},
        {type: 'toast', id: 'query'},
        {type: 'persist', buttons: saved({query: 'hidden'})},
      ],
    ],
    [
      'another flight lands while this one is in the air: the saved record keeps it hidden and it flies on',
      [
        {type: 'ready', id: 'router', reduced: false},
        {type: 'ready', id: 'query', reduced: true},
        {type: 'loaded', buttons: saved({router: 'hidden', query: 'hidden'})},
      ],
      {router: 'animating', query: 'hidden'},
      [
        {type: 'fly', id: 'router'},
        {type: 'hide', id: 'router'},
        {type: 'hide', id: 'query'},
        {type: 'toast', id: 'query'},
        {type: 'persist', buttons: saved({router: 'hidden', query: 'hidden'})},
      ],
    ],
    [
      'a reload of a project that hid it: hidden again, no flight, no toast',
      [
        {type: 'loaded', buttons: saved({router: 'hidden'})},
        {type: 'ready', id: 'router', reduced: false},
      ],
      {router: 'hidden'},
      [{type: 'hide', id: 'router'}],
    ],
    [
      'the user shows it: it comes back, the project remembers, and it never flies again',
      [
        {type: 'loaded', buttons: saved({query: 'hidden'})},
        {type: 'show', id: 'query'},
        {type: 'ready', id: 'query', reduced: false},
        {type: 'loaded', buttons: saved({query: 'visible'})},
      ],
      {query: 'visible'},
      [
        {type: 'hide', id: 'query'},
        {type: 'show', id: 'query'},
        {type: 'persist', buttons: saved({query: 'visible'})},
      ],
    ],
    [
      'the user hides a button that never flew: hidden, remembered, no flight, no toast',
      [
        {type: 'hide', id: 'router'},
        {type: 'ready', id: 'router', reduced: false},
      ],
      {router: 'hidden'},
      [
        {type: 'hide', id: 'router'},
        {type: 'persist', buttons: saved({router: 'hidden'})},
      ],
    ],
    [
      'the user hides a button mid-flight: the flight stops without a toast',
      [
        {type: 'ready', id: 'router', reduced: false},
        {type: 'hide', id: 'router'},
        {type: 'landed', id: 'router'},
      ],
      {router: 'hidden'},
      [
        {type: 'fly', id: 'router'},
        {type: 'hide', id: 'router'},
        {type: 'cancel', id: 'router'},
        {type: 'hide', id: 'router'},
        {type: 'persist', buttons: saved({router: 'hidden'})},
      ],
    ],
    [
      'the widget closes mid-flight: the flight stops and still lands hidden with one toast',
      [
        {type: 'ready', id: 'router', reduced: false},
        {type: 'closed', id: 'router'},
        {type: 'landed', id: 'router'},
        {type: 'closed', id: 'router'},
      ],
      {router: 'hidden'},
      [
        {type: 'fly', id: 'router'},
        {type: 'hide', id: 'router'},
        {type: 'cancel', id: 'router'},
        {type: 'hide', id: 'router'},
        {type: 'toast', id: 'router'},
        {type: 'persist', buttons: saved({router: 'hidden'})},
      ],
    ],
    [
      'the button leaves the page mid-flight: the flight stops, the style lets it go and nothing is remembered',
      [
        {type: 'ready', id: 'router', reduced: false},
        {type: 'lost', id: 'router'},
        {type: 'landed', id: 'router'},
      ],
      {router: 'untouched'},
      [
        {type: 'fly', id: 'router'},
        {type: 'hide', id: 'router'},
        {type: 'cancel', id: 'router'},
        {type: 'show', id: 'router'},
      ],
    ],
    [
      'the user shows a button mid-flight: the flight stops, it comes back, no toast, and it never flies again',
      [
        {type: 'ready', id: 'unified', reduced: false},
        {type: 'show', id: 'unified'},
        {type: 'landed', id: 'unified'},
        {type: 'ready', id: 'unified', reduced: false},
      ],
      {unified: 'visible'},
      [
        {type: 'fly', id: 'unified'},
        {type: 'hide', id: 'unified'},
        {type: 'cancel', id: 'unified'},
        {type: 'show', id: 'unified'},
        {type: 'persist', buttons: saved({unified: 'visible'})},
      ],
    ],
    [
      'the saved record says visible while the button is hidden: it comes back',
      [
        {type: 'loaded', buttons: saved({query: 'hidden'})},
        {type: 'loaded', buttons: saved({query: 'visible'})},
      ],
      {query: 'visible'},
      [
        {type: 'hide', id: 'query'},
        {type: 'show', id: 'query'},
      ],
    ],
  ])('%s', (_name, events, expectedButtons, expectedEffects) => {
    const folded = events.reduce<{state: FlightMachine.State; effects: FlightMachine.Action[]}>(
      (previous, event) => {
        const next = FlightMachine.transitionFlight(previous.state, event)
        return {state: next.state, effects: [...previous.effects, ...next.effects]}
      },
      {state: FlightMachine.initial, effects: []},
    )
    expect(folded.state.buttons).toEqual({...FlightMachine.initial.buttons, ...expectedButtons})
    expect(folded.effects).toEqual(expectedEffects)
  })
})
