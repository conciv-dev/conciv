import {describe, expect, it} from 'vitest'
import * as FlightMachine from '../../src/devtools-flight-machine.js'

describe('a TanStack devtools button flies into its tab once per project', () => {
  const saved = (
    buttons: Partial<FlightMachine.Buttons<FlightMachine.Saved>>,
  ): FlightMachine.Buttons<FlightMachine.Saved> => ({
    router: 'untouched',
    query: 'untouched',
    unified: 'untouched',
    ...buttons,
  })

  const OPEN: FlightMachine.Tabs = {router: 'open', query: 'open'}

  const SHUT: FlightMachine.Tabs = {router: 'closed', query: 'closed'}

  const seen = (
    present: readonly FlightMachine.Devtool[],
    tabs: FlightMachine.Tabs = OPEN,
    reduced = false,
  ): FlightMachine.Event => ({type: 'observed', present, tabs, reduced})

  it.each<[string, FlightMachine.Event[], Partial<FlightMachine.State['buttons']>, FlightMachine.Action[]]>([
    [
      'the button is on the page and its tab is listed: the page is told it shows, and its logo flies',
      [seen(['router'])],
      {router: 'animating'},
      [
        {type: 'show', id: 'router'},
        {type: 'fly', id: 'router'},
      ],
    ],
    [
      'the flight lands: the button hides, the toast shows, the project remembers',
      [seen(['router']), seen(['router']), {type: 'landed', id: 'router'}],
      {router: 'hidden'},
      [
        {type: 'show', id: 'router'},
        {type: 'fly', id: 'router'},
        {type: 'hide', id: 'router'},
        {type: 'toast', id: 'router'},
        {type: 'persist', id: 'router', saved: 'hidden'},
      ],
    ],
    [
      'the user prefers reduced motion: no flight, hidden at once',
      [seen(['query'], OPEN, true)],
      {query: 'hidden'},
      [
        {type: 'show', id: 'query'},
        {type: 'hide', id: 'query'},
        {type: 'toast', id: 'query'},
        {type: 'persist', id: 'query', saved: 'hidden'},
      ],
    ],
    [
      'another flight lands while this one is in the air: the record leaves it untouched and it flies on, until a newer record shows it',
      [
        seen(['router']),
        seen(['router', 'query'], OPEN, true),
        {type: 'loaded', buttons: saved({query: 'hidden'})},
        {type: 'loaded', buttons: saved({router: 'visible', query: 'hidden'})},
        {type: 'landed', id: 'router'},
      ],
      {router: 'visible', query: 'hidden'},
      [
        {type: 'show', id: 'router'},
        {type: 'fly', id: 'router'},
        {type: 'show', id: 'query'},
        {type: 'hide', id: 'query'},
        {type: 'toast', id: 'query'},
        {type: 'persist', id: 'query', saved: 'hidden'},
        {type: 'cancel', id: 'router'},
        {type: 'show', id: 'router'},
      ],
    ],
    [
      'a reload of a project that hid it: hidden again, no flight, no toast',
      [{type: 'loaded', buttons: saved({router: 'hidden'})}, seen(['router'])],
      {router: 'hidden'},
      [
        {type: 'hide', id: 'router'},
        {type: 'hide', id: 'router'},
      ],
    ],
    [
      'the user shows it: it comes back, the project remembers, and it never flies again',
      [
        {type: 'loaded', buttons: saved({query: 'hidden'})},
        {type: 'show', id: 'query'},
        seen(['query']),
        {type: 'loaded', buttons: saved({query: 'visible'})},
      ],
      {query: 'visible'},
      [
        {type: 'hide', id: 'query'},
        {type: 'show', id: 'query'},
        {type: 'persist', id: 'query', saved: 'visible'},
        {type: 'show', id: 'query'},
      ],
    ],
    [
      'the user hides a button that never flew: hidden, remembered, no flight, no toast',
      [{type: 'hide', id: 'router'}, seen(['router'])],
      {router: 'hidden'},
      [
        {type: 'hide', id: 'router'},
        {type: 'persist', id: 'router', saved: 'hidden'},
        {type: 'hide', id: 'router'},
      ],
    ],
    [
      'the user hides a button mid-flight: the flight stops without a toast',
      [seen(['router']), {type: 'hide', id: 'router'}, {type: 'landed', id: 'router'}],
      {router: 'hidden'},
      [
        {type: 'show', id: 'router'},
        {type: 'fly', id: 'router'},
        {type: 'cancel', id: 'router'},
        {type: 'hide', id: 'router'},
        {type: 'persist', id: 'router', saved: 'hidden'},
      ],
    ],
    [
      'the widget closes mid-flight: the flight stops and lands hidden at once with one toast, and its late landing is ignored',
      [seen(['router']), seen(['router'], SHUT), {type: 'landed', id: 'router'}, seen(['router'], SHUT)],
      {router: 'hidden'},
      [
        {type: 'show', id: 'router'},
        {type: 'fly', id: 'router'},
        {type: 'cancel', id: 'router'},
        {type: 'hide', id: 'router'},
        {type: 'toast', id: 'router'},
        {type: 'persist', id: 'router', saved: 'hidden'},
        {type: 'hide', id: 'router'},
      ],
    ],
    [
      'the flight fails on its way in: the button still hides, toasts once and is remembered, and a late landing of the same flight is ignored',
      [seen(['router']), {type: 'flight.failed', id: 'router'}, {type: 'landed', id: 'router'}],
      {router: 'hidden'},
      [
        {type: 'show', id: 'router'},
        {type: 'fly', id: 'router'},
        {type: 'hide', id: 'router'},
        {type: 'toast', id: 'router'},
        {type: 'persist', id: 'router', saved: 'hidden'},
      ],
    ],
    [
      'a flight fails after the user showed the button: nothing happens, because the button is no longer in the air',
      [seen(['unified']), {type: 'show', id: 'unified'}, {type: 'flight.failed', id: 'unified'}],
      {unified: 'visible'},
      [
        {type: 'show', id: 'unified'},
        {type: 'fly', id: 'unified'},
        {type: 'cancel', id: 'unified'},
        {type: 'show', id: 'unified'},
        {type: 'persist', id: 'unified', saved: 'visible'},
      ],
    ],
    [
      'the button leaves the page mid-flight: the flight stops, the button is let go and nothing is remembered',
      [seen(['router']), seen([]), {type: 'landed', id: 'router'}],
      {router: 'untouched'},
      [
        {type: 'show', id: 'router'},
        {type: 'fly', id: 'router'},
        {type: 'cancel', id: 'router'},
        {type: 'show', id: 'router'},
      ],
    ],
    [
      'the user shows a button mid-flight: the flight stops, it comes back, no toast, and it never flies again',
      [seen(['unified']), {type: 'show', id: 'unified'}, {type: 'landed', id: 'unified'}, seen(['unified'])],
      {unified: 'visible'},
      [
        {type: 'show', id: 'unified'},
        {type: 'fly', id: 'unified'},
        {type: 'cancel', id: 'unified'},
        {type: 'show', id: 'unified'},
        {type: 'persist', id: 'unified', saved: 'visible'},
        {type: 'show', id: 'unified'},
      ],
    ],
    [
      'a newer record puts a hidden button back to untouched: it comes back',
      [
        {type: 'loaded', buttons: saved({query: 'hidden'})},
        {type: 'loaded', buttons: saved({})},
      ],
      {},
      [
        {type: 'hide', id: 'query'},
        {type: 'show', id: 'query'},
      ],
    ],
    [
      'the button is on the page while its tab is closed: the page keeps showing it and nothing flies',
      [seen(['router'], SHUT)],
      {},
      [{type: 'show', id: 'router'}],
    ],
    ['nothing is on the page: nothing is told and nothing flies', [seen([])], {}, []],
    [
      'the unified button needs one of its two tabs: with only the Router tab open it flies',
      [seen(['unified'], {router: 'open', query: 'closed'})],
      {unified: 'animating'},
      [
        {type: 'show', id: 'unified'},
        {type: 'fly', id: 'unified'},
      ],
    ],
    [
      'three buttons in three states are each told what they are: the hidden one stays hidden, the shown one stays shown, and only the untouched one flies',
      [{type: 'hide', id: 'router'}, {type: 'show', id: 'query'}, seen(['router', 'query', 'unified'])],
      {router: 'hidden', query: 'visible', unified: 'animating'},
      [
        {type: 'hide', id: 'router'},
        {type: 'persist', id: 'router', saved: 'hidden'},
        {type: 'show', id: 'query'},
        {type: 'persist', id: 'query', saved: 'visible'},
        {type: 'hide', id: 'router'},
        {type: 'show', id: 'query'},
        {type: 'show', id: 'unified'},
        {type: 'fly', id: 'unified'},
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

describe('a toast names the tabs a hidden TanStack button moved into', () => {
  it.each<[string, FlightMachine.Devtool, FlightMachine.Tabs, readonly FlightMachine.Tab[]]>([
    ['the Router button names the Router tab', 'router', {router: 'open', query: 'open'}, ['router']],
    [
      'the unified button names both tabs while both are shown',
      'unified',
      {router: 'visible', query: 'open'},
      ['router', 'query'],
    ],
    ['the unified button names only the tab that is shown', 'unified', {router: 'closed', query: 'open'}, ['query']],
    [
      'the unified button names both tabs when neither is shown, because there is nowhere else to send the user',
      'unified',
      {router: 'closed', query: 'closed'},
      ['router', 'query'],
    ],
    [
      'the Query button names its own tab even while that tab is closed',
      'query',
      {router: 'open', query: 'closed'},
      ['query'],
    ],
  ])('%s', (_name, devtool, tabs, expected) => {
    expect(FlightMachine.listedTabs(devtool, tabs)).toEqual(expected)
  })
})
