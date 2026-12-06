import {describe, expect, it} from 'vitest'
import {reconcilePagePermissions} from '../../src/machine.js'

describe('a page that opens is offered to the agent', () => {
  it('grants the page permissions while a tab is open and takes them back when none is', () => {
    expect(reconcilePagePermissions(undefined, true)).toEqual([
      {action: 'page', resource: '*', effect: 'allow'},
      {action: 'skill', resource: 'page', effect: 'allow'},
    ])
    expect(reconcilePagePermissions(reconcilePagePermissions(undefined, true), true)).toBeUndefined()
    expect(reconcilePagePermissions(reconcilePagePermissions(undefined, true), false)).toEqual([])
  })
})
