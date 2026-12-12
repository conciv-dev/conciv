import {describe, expect, it} from 'vitest'
import {persistenceErrors} from '@conciv/errors'
import {
  REBUILD_AFTER_APPENDS,
  startHistoryPersist,
  transitionHistoryPersist,
  type HistoryPersistEffect,
  type HistoryPersistEvent,
  type HistoryPersistTransition,
} from '../../src/history-persist-machine.js'
import {emptyStack, step} from '../../src/stack.js'
import {push} from '../utils/stack-events.js'

describe('the widget history reaches the engine once it is trusted, one write at a time', () => {
  const at = (href: string) => step(emptyStack(), push(href))
  const row = at('/saved')
  const first = at('/first')
  const second = at('/second')
  const third = at('/third')
  const last = at('/last')
  const pages = Array.from({length: REBUILD_AFTER_APPENDS}, (_, index) => at(`/page-${index}`))
  const notRead = persistenceErrors.HISTORY_NOT_READ({widget: 'docs'})
  const notStored = persistenceErrors.HISTORY_NOT_STORED({widget: 'docs'})
  const trusted: HistoryPersistEvent = {type: 'trusted'}
  const untrusted: HistoryPersistEvent = {type: 'untrusted'}
  const checking: HistoryPersistEvent = {type: 'checking'}
  const left: HistoryPersistEvent = {type: 'left'}
  const read = (stack = row): HistoryPersistEvent => ({type: 'read-done', stack})
  const user = (stack = first): HistoryPersistEvent => ({type: 'changed', stack, user: true})
  const system = (stack = first): HistoryPersistEvent => ({type: 'changed', stack, user: false})
  const done = (outcome: 'written' | 'taken' | 'gone' | 'full'): HistoryPersistEvent => ({type: 'write-done', outcome})
  const writeFailed: HistoryPersistEvent = {type: 'write-failed', error: notStored}
  const readFailed: HistoryPersistEvent = {type: 'read-failed', error: notRead}
  const nothingToRestore: HistoryPersistEvent = {type: 'read-done', stack: undefined}
  const disposed: HistoryPersistEvent = {type: 'disposed'}
  const run = (events: readonly HistoryPersistEvent[]) =>
    events.reduce<{step: HistoryPersistTransition; effects: HistoryPersistEffect[]}>(
      (walked, event) => {
        const next = transitionHistoryPersist(walked.step.state, event)
        return {step: next, effects: [...walked.effects, ...next.effects]}
      },
      {step: startHistoryPersist(), effects: []},
    )

  it.each([
    {
      name: 'the row is read on trust and restored when nothing moved, then each change is written',
      events: [trusted, read(), system()],
      effects: [
        {type: 'read'},
        {type: 'restore', stack: row},
        {type: 'settled'},
        {type: 'write', stack: first, base: row},
      ],
      state: 'writing',
    },
    {
      name: 'a full log is rebuilt at once',
      events: [trusted, read(), system(), done('full')],
      effects: [
        {type: 'read'},
        {type: 'restore', stack: row},
        {type: 'settled'},
        {type: 'write', stack: first, base: row},
        {type: 'write', stack: first, base: undefined},
      ],
      state: 'writing',
    },
    {
      name: 'after 50 appends the next request is a rebuild, and a rebuild that lands restarts the count',
      events: [
        trusted,
        read(),
        ...pages.flatMap((page) => [system(page), done('written')]),
        system(last),
        done('written'),
        system(third),
      ],
      effects: [
        {type: 'read'},
        {type: 'restore', stack: row},
        {type: 'settled'},
        ...pages.map((page, index) => ({type: 'write', stack: page, base: [row, ...pages][index]})),
        {type: 'write', stack: last, base: undefined},
        {type: 'write', stack: third, base: last},
      ],
      state: 'writing',
    },
    {
      name: 'system moves before the read do not stop the restore',
      events: [system(), trusted, read()],
      effects: [{type: 'read'}, {type: 'restore', stack: row}, {type: 'settled'}],
      state: 'idle',
    },
    {
      name: 'a user move before the read keeps the user’s stack and writes it',
      events: [user(), system(second), trusted, read()],
      effects: [{type: 'read'}, {type: 'write', stack: second, base: undefined}, {type: 'settled'}],
      state: 'writing',
    },
    {
      name: 'an empty log, or one that replays to nothing, is not restored: the current stack is written',
      events: [system(), trusted, nothingToRestore],
      effects: [{type: 'read'}, {type: 'write', stack: first, base: undefined}, {type: 'settled'}],
      state: 'writing',
    },
    {
      name: 'one write is in flight, the newest change replaces the pending one, and changes coalesced behind a request are sent as one diff from what the engine acknowledged',
      events: [trusted, read(), system(), system(second), system(third), done('written'), done('written')],
      effects: [
        {type: 'read'},
        {type: 'restore', stack: row},
        {type: 'settled'},
        {type: 'write', stack: first, base: row},
        {type: 'write', stack: third, base: first},
      ],
      state: 'idle',
    },
    {
      name: 'a write another mount superseded stops the writing',
      events: [trusted, read(), system(), done('taken'), system(second), left],
      effects: [
        {type: 'read'},
        {type: 'restore', stack: row},
        {type: 'settled'},
        {type: 'write', stack: first, base: row},
      ],
      state: 'stale',
    },
    {
      name: 'a write whose row the engine evicted reads the row again and, the history having settled, writes the current stack over it with no restore',
      events: [trusted, read(), system(), done('gone'), system(second), read(), done('written')],
      effects: [
        {type: 'read'},
        {type: 'restore', stack: row},
        {type: 'settled'},
        {type: 'write', stack: first, base: row},
        {type: 'read'},
        {type: 'write', stack: second, base: undefined},
      ],
      state: 'idle',
    },
    {
      name: 'a write whose row is gone again right after the read again stops the writing, so an engine that keeps no row is not asked forever',
      events: [trusted, read(), system(), done('gone'), read(), done('gone'), system(second), left],
      effects: [
        {type: 'read'},
        {type: 'restore', stack: row},
        {type: 'settled'},
        {type: 'write', stack: first, base: row},
        {type: 'read'},
        {type: 'write', stack: first, base: undefined},
      ],
      state: 'stale',
    },
    {
      name: 'a write whose row is gone keeps the stack it sent for the read again, and the read again that fails is sent again on the page left',
      events: [trusted, read(), system(), done('gone'), readFailed, left, nothingToRestore],
      effects: [
        {type: 'read'},
        {type: 'restore', stack: row},
        {type: 'settled'},
        {type: 'write', stack: first, base: row},
        {type: 'read'},
        {type: 'log', error: notRead},
        {type: 'read'},
        {type: 'write', stack: first, base: undefined},
      ],
      state: 'writing',
    },
    {
      name: 'a write whose row is gone while the engine does not trust the browser reads again only once it does',
      events: [trusted, read(), system(), untrusted, done('gone')],
      effects: [
        {type: 'read'},
        {type: 'restore', stack: row},
        {type: 'settled'},
        {type: 'write', stack: first, base: row},
      ],
      state: 'waiting-trust',
    },
    {
      name: 'a failed write is logged and the latest stack is sent with the next change',
      events: [trusted, read(), system(), writeFailed, system(second)],
      effects: [
        {type: 'read'},
        {type: 'restore', stack: row},
        {type: 'settled'},
        {type: 'write', stack: first, base: row},
        {type: 'log', error: notStored},
        {type: 'write', stack: second, base: undefined},
      ],
      state: 'writing',
    },
    {
      name: 'a failed write is sent again when the engine trusts the browser again',
      events: [trusted, read(), system(), untrusted, writeFailed, system(second), trusted],
      effects: [
        {type: 'read'},
        {type: 'restore', stack: row},
        {type: 'settled'},
        {type: 'write', stack: first, base: row},
        {type: 'log', error: notStored},
        {type: 'write', stack: second, base: undefined},
      ],
      state: 'writing',
    },
    {
      name: 'a failed write is sent again when the page is left',
      events: [trusted, read(), system(), writeFailed, left],
      effects: [
        {type: 'read'},
        {type: 'restore', stack: row},
        {type: 'settled'},
        {type: 'write', stack: first, base: row},
        {type: 'log', error: notStored},
        {type: 'write', stack: first, base: undefined},
      ],
      state: 'writing',
    },
    {
      name: 'a failed read is logged and settles the history once, it is read again on the page left and the next change, and a read after the history settled writes over the row instead of restoring it',
      events: [trusted, readFailed, left, readFailed, system(), read()],
      effects: [
        {type: 'read'},
        {type: 'log', error: notRead},
        {type: 'settled'},
        {type: 'read'},
        {type: 'log', error: notRead},
        {type: 'read'},
        {type: 'write', stack: first, base: undefined},
      ],
      state: 'writing',
    },
    {
      name: 'a failed read settles the history',
      events: [trusted, readFailed],
      effects: [{type: 'read'}, {type: 'log', error: notRead}, {type: 'settled'}],
      state: 'waiting-trust',
    },
    {
      name: 'a trust check does not settle the history, an engine that does not trust the browser settles it at once, and the read after a login keeps the user’s stack',
      events: [checking, system(), untrusted, untrusted, user(second), trusted, read()],
      effects: [{type: 'settled'}, {type: 'read'}, {type: 'write', stack: second, base: undefined}],
      state: 'writing',
    },
    {
      name: 'nothing is read before the engine trusts the browser',
      events: [user(), system(second), left],
      effects: [],
      state: 'waiting-trust',
    },
    {
      name: 'changes while the engine does not trust the browser wait for its trust',
      events: [trusted, read(), untrusted, system(), system(second), trusted],
      effects: [
        {type: 'read'},
        {type: 'restore', stack: row},
        {type: 'settled'},
        {type: 'write', stack: second, base: row},
      ],
      state: 'writing',
    },
    {
      name: 'disposing while a request is in flight diffs the pending stack from the one in flight once it lands, and closes',
      events: [trusted, read(), system(), system(second), disposed, done('written'), system(third)],
      effects: [
        {type: 'read'},
        {type: 'restore', stack: row},
        {type: 'settled'},
        {type: 'write', stack: first, base: row},
        {type: 'write', stack: second, base: first},
      ],
      state: 'closed',
    },
    {
      name: 'disposing while a write is in flight waits for it before closing',
      events: [trusted, read(), system(), system(second), disposed, system(third)],
      effects: [
        {type: 'read'},
        {type: 'restore', stack: row},
        {type: 'settled'},
        {type: 'write', stack: first, base: row},
      ],
      state: 'closing',
    },
    {
      name: 'disposing while a write another mount superseded is in flight sends nothing more',
      events: [trusted, read(), system(), system(second), disposed, done('taken')],
      effects: [
        {type: 'read'},
        {type: 'restore', stack: row},
        {type: 'settled'},
        {type: 'write', stack: first, base: row},
      ],
      state: 'closed',
    },
    {
      name: 'disposing while a write whose row is gone is in flight reads nothing and sends nothing more',
      events: [trusted, read(), system(), system(second), disposed, done('gone')],
      effects: [
        {type: 'read'},
        {type: 'restore', stack: row},
        {type: 'settled'},
        {type: 'write', stack: first, base: row},
      ],
      state: 'closed',
    },
    {
      name: 'disposing while a write that fails is in flight sends the pending one, one last time',
      events: [trusted, read(), system(), system(second), disposed, writeFailed],
      effects: [
        {type: 'read'},
        {type: 'restore', stack: row},
        {type: 'settled'},
        {type: 'write', stack: first, base: row},
        {type: 'write', stack: second, base: undefined},
      ],
      state: 'closed',
    },
    {
      name: 'disposing while a write with nothing pending is in flight closes at once',
      events: [trusted, read(), system(), disposed, done('written')],
      effects: [
        {type: 'read'},
        {type: 'restore', stack: row},
        {type: 'settled'},
        {type: 'write', stack: first, base: row},
      ],
      state: 'closed',
    },
    {
      name: 'disposing with a failed write pending sends it without waiting and closes',
      events: [trusted, read(), system(), writeFailed, disposed],
      effects: [
        {type: 'read'},
        {type: 'restore', stack: row},
        {type: 'settled'},
        {type: 'write', stack: first, base: row},
        {type: 'log', error: notStored},
        {type: 'write', stack: first, base: undefined},
      ],
      state: 'closed',
    },
  ])('$name', ({events, effects, state}) => {
    const walked = run(events)
    expect(walked.effects).toEqual(effects)
    expect(walked.step.state.type).toBe(state)
  })
})
