// @vitest-environment happy-dom
import * as ourReact from 'react'
import {describe, expect, test} from 'vitest'
import {pageReactFrom, reactModuleUrl} from '../../src/react-devtools/slot.js'
import {describeSlot, type HookSlot, startPanel, transitionPanel} from '../../src/react-devtools/panel-machine.js'

describe('what the panel may do with the hook slot it finds', () => {
  test('it installs where the page has no hook, upgrades a stub or an instrumented hook, joins a devtools hook nobody drives, and declines one whose agent is already running', () => {
    const counts = {registered: 1, readable: 1}
    const decide = (slot: HookSlot) => {
      const observed = {slot, counts}
      const seen = transitionPanel(startPanel(), {type: 'slot.observed', observed})
      expect(seen.effects).toEqual([{type: 'backend.install'}])
      return transitionPanel(seen.state, {type: 'backend.installed'}).state
    }

    expect(decide({kind: 'absent'})).toMatchObject({status: 'framing', decision: {action: 'install'}})
    expect(decide({kind: 'refresh-stub'})).toMatchObject({status: 'framing', decision: {action: 'upgrade'}})
    expect(decide({kind: 'instrumented', source: 'bippy-0.6.1'})).toMatchObject({
      status: 'framing',
      decision: {action: 'upgrade'},
    })
    expect(decide({kind: 'unrecognised'})).toMatchObject({status: 'framing', decision: {action: 'upgrade'}})
    expect(decide({kind: 'devtools', agent: false, interfaces: 0})).toMatchObject({
      status: 'framing',
      decision: {action: 'join'},
    })
    expect(decide({kind: 'devtools', agent: true, interfaces: 2})).toMatchObject({status: 'declined'})

    expect(describeSlot({kind: 'instrumented', source: 'bippy-0.6.1'})).toContain('bippy-0.6.1')
    expect(describeSlot({kind: 'devtools', agent: true, interfaces: 1})).toContain('agent')
  })
})

describe("the page's own React module the panel reads a component through", () => {
  test('it is taken only from a same-origin script-like resource that is a React module, and a module that is conciv\u2019s own React or carries no version is refused', () => {
    const entry = (name: string, initiatorType: string) => ({entryType: 'resource', name, initiatorType})
    const served = `${location.origin}/node_modules/.vite/deps/react.js?v=1`

    expect(reactModuleUrl([entry(served, 'script')])).toBe(served)
    expect(reactModuleUrl([entry(served, 'img')])).toBeUndefined()
    expect(
      reactModuleUrl([entry('https://evil.example.com/node_modules/.vite/deps/react.js', 'script')]),
    ).toBeUndefined()
    expect(reactModuleUrl([entry(`${location.origin}/src/main.tsx`, 'script')])).toBeUndefined()
    expect(reactModuleUrl([{entryType: 'navigation', name: served}])).toBeUndefined()

    const internals = {H: null}
    expect(
      pageReactFrom({version: '19.3.1', __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: internals}),
    ).toEqual({version: '19.3.1', internals})
    expect(pageReactFrom(ourReact)).toBeUndefined()
    expect(
      pageReactFrom({version: 19, __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: internals}),
    ).toBeUndefined()
    expect(pageReactFrom({version: '19.3.1'})).toBeUndefined()
  })
})
