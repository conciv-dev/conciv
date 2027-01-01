import {describe, expect, it} from 'vitest'
import {
  createTrustState,
  transitionTrust,
  type TrustEvent,
  type TrustState,
} from '../../src/promise/connection/trust.js'

describe('what a login does to the page', () => {
  const after = (state: TrustState, ...events: readonly TrustEvent[]): TrustState =>
    events.reduce((held, event) => transitionTrust(held, event).state, state)

  it('a page with no login is untrusted, a login trusts it and is remembered, and only a refusal naming the login it holds revokes it and forgets it', () => {
    const start = createTrustState(undefined)
    expect(start).toEqual({trust: 'checking', token: undefined})

    const untrusted = transitionTrust(start, {type: 'trust-refused', token: ''})
    expect(untrusted.state).toEqual({trust: 'untrusted', token: undefined})
    expect(untrusted.effects).toEqual([
      {type: 'forget-token', token: ''},
      {type: 'status', status: 'untrusted', previous: 'checking'},
    ])

    const trusted = transitionTrust(untrusted.state, {type: 'trusted', token: 'token-a'})
    expect(trusted.state).toEqual({trust: 'trusted', token: 'token-a'})
    expect(trusted.effects).toEqual([
      {type: 'store-token', token: 'token-a'},
      {type: 'status', status: 'trusted', previous: 'untrusted'},
    ])

    expect(transitionTrust(trusted.state, {type: 'unauthorized', token: 'token-old'})).toEqual({
      state: trusted.state,
      effects: [],
    })
    expect(transitionTrust(trusted.state, {type: 'trust-refused', token: 'token-old'})).toEqual({
      state: trusted.state,
      effects: [],
    })
    expect(transitionTrust(createTrustState('token-a'), {type: 'unauthorized', token: 'token-a'})).toEqual({
      state: {trust: 'checking', token: 'token-a'},
      effects: [],
    })

    const revoked = transitionTrust(trusted.state, {type: 'unauthorized', token: 'token-a'})
    expect(revoked.state).toEqual({trust: 'revoked', token: undefined})
    expect(revoked.effects).toEqual([
      {type: 'forget-token', token: 'token-a'},
      {type: 'status', status: 'revoked', previous: 'trusted'},
    ])

    expect(transitionTrust(revoked.state, {type: 'revoked'})).toEqual({state: revoked.state, effects: []})
    expect(after(revoked.state, {type: 'trusted', token: 'token-b'}, {type: 'revoked'})).toEqual({
      trust: 'revoked',
      token: undefined,
    })
  })

  it('a page still checking turns unreachable when nothing answers, a login stored in another tab asks for a check unless the page is already trusted, and the connection going away turns it unreachable', () => {
    const checking = createTrustState(undefined)
    expect(transitionTrust(checking, {type: 'trust-unanswered'}).state).toEqual({
      trust: 'unreachable',
      token: undefined,
    })

    const trusted = after(checking, {type: 'trusted', token: 'token-a'})
    expect(transitionTrust(trusted, {type: 'trust-unanswered'})).toEqual({state: trusted, effects: []})
    expect(transitionTrust(trusted, {type: 'token-stored'})).toEqual({state: trusted, effects: []})

    const untrusted = after(checking, {type: 'trust-refused', token: ''})
    expect(transitionTrust(untrusted, {type: 'token-stored'})).toEqual({
      state: untrusted,
      effects: [{type: 'check-stored-token'}],
    })

    expect(transitionTrust(trusted, {type: 'gone'})).toEqual({
      state: {trust: 'unreachable', token: 'token-a'},
      effects: [{type: 'status', status: 'unreachable', previous: 'trusted'}],
    })
  })
})
