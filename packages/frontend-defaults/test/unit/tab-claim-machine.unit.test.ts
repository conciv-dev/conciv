// @vitest-environment node
import {describe, expect, it} from 'vitest'
import {BrowserTabId} from '@conciv/types/chat-types'
import {
  startTabClaim,
  transitionTabClaim,
  type TabClaimEffect,
  type TabClaimEvent,
  type TabClaimTransition,
} from '../../src/runtime/browser-tab/tab-claim-machine.js'

describe('the browser tab claim settles on an id and whether its history may be kept', () => {
  const uuid = () => crypto.randomUUID()
  const stored = BrowserTabId.parse(`tab_${uuid()}`)
  const deep = BrowserTabId.parse([`tab_${uuid()}`, ...Array.from({length: 7}, uuid)].join('.'))
  const first = uuid()
  const second = uuid()
  const read = (tab: BrowserTabId): TabClaimEvent => ({type: 'id-read', read: 'value', tab})
  const made = (value: string): TabClaimEvent => ({type: 'uuid-made', uuid: value})
  const lock = (answer: 'granted' | 'refused' | 'unavailable' | 'failed'): TabClaimEvent => ({
    type: 'lock-answered',
    answer,
  })
  const saved = (result: 'ok' | 'failed'): TabClaimEvent => ({type: 'id-saved', saved: result})
  const run = (events: readonly TabClaimEvent[]) =>
    events.reduce<{step: TabClaimTransition; effects: TabClaimEffect[]}>(
      (walked, event) => {
        const step = transitionTabClaim(walked.step.state, event)
        return {step, effects: [...walked.effects, ...step.effects]}
      },
      {step: startTabClaim(), effects: [...startTabClaim().effects]},
    )

  it.each([
    {
      name: 'a stored id whose lock is granted is kept and persisted',
      events: [read(stored), lock('granted')],
      effects: [{type: 'read-id'}, {type: 'request-lock', tab: stored}],
      claimed: {tab: stored, persist: true},
    },
    {
      name: 'no stored id makes a fresh one, saves it and claims it',
      events: [{type: 'id-read', read: 'missing'} as const, made(first), saved('ok'), lock('granted')],
      effects: [
        {type: 'read-id'},
        {type: 'make-uuid'},
        {type: 'save-id', tab: `tab_${first}`},
        {type: 'request-lock', tab: `tab_${first}`},
      ],
      claimed: {tab: `tab_${first}`, persist: true},
    },
    {
      name: 'a fresh id that could not be saved is not persisted',
      events: [{type: 'id-read', read: 'missing'} as const, made(first), saved('failed')],
      effects: [{type: 'read-id'}, {type: 'make-uuid'}, {type: 'save-id', tab: `tab_${first}`}],
      claimed: {tab: `tab_${first}`, persist: false},
    },
    {
      name: 'a storage that cannot be read gives a fresh id, neither saved nor persisted',
      events: [{type: 'id-read', read: 'unreadable'} as const, made(first)],
      effects: [{type: 'read-id'}, {type: 'make-uuid'}],
      claimed: {tab: `tab_${first}`, persist: false},
    },
    {
      name: 'a stored id another tab holds derives a child of it, saved and claimed',
      events: [read(stored), lock('refused'), made(first), saved('ok'), lock('granted')],
      effects: [
        {type: 'read-id'},
        {type: 'request-lock', tab: stored},
        {type: 'make-uuid'},
        {type: 'save-id', tab: `${stored}.${first}`},
        {type: 'request-lock', tab: `${stored}.${first}`},
      ],
      claimed: {tab: `${stored}.${first}`, persist: true},
    },
    {
      name: 'a held id of 8 segments gets a fresh root instead of a ninth segment',
      events: [read(deep), lock('refused'), made(first), saved('ok'), lock('granted')],
      effects: [
        {type: 'read-id'},
        {type: 'request-lock', tab: deep},
        {type: 'make-uuid'},
        {type: 'save-id', tab: `tab_${first}`},
        {type: 'request-lock', tab: `tab_${first}`},
      ],
      claimed: {tab: `tab_${first}`, persist: true},
    },
    {
      name: 'a second refusal takes a fresh id of its own, derived from nothing and never saved',
      events: [read(stored), lock('refused'), made(first), saved('ok'), lock('refused'), made(second)],
      effects: [
        {type: 'read-id'},
        {type: 'request-lock', tab: stored},
        {type: 'make-uuid'},
        {type: 'save-id', tab: `${stored}.${first}`},
        {type: 'request-lock', tab: `${stored}.${first}`},
        {type: 'make-uuid'},
      ],
      claimed: {tab: `tab_${second}`, persist: false},
    },
    {
      name: 'no lock manager takes a fresh id rather than the stored one, which another document may also hold',
      events: [read(stored), lock('unavailable'), made(first)],
      effects: [{type: 'read-id'}, {type: 'request-lock', tab: stored}, {type: 'make-uuid'}],
      claimed: {tab: `tab_${first}`, persist: false},
    },
    {
      name: 'a failed lock request takes a fresh id rather than the stored one',
      events: [read(stored), lock('failed'), made(first)],
      effects: [{type: 'read-id'}, {type: 'request-lock', tab: stored}, {type: 'make-uuid'}],
      claimed: {tab: `tab_${first}`, persist: false},
    },
  ])('$name', ({events, effects, claimed}) => {
    const walked = run(events)
    expect(walked.effects).toEqual(effects)
    expect(walked.step.state).toEqual({type: 'claimed', ...claimed})
    expect(BrowserTabId.safeParse(claimed.tab).success).toBe(true)
  })
})
