import {describe, expect, it} from 'vitest'
import {createHostState, type HostEndpoint, transitionHost} from '../../src/plugin/host-machine'

describe('the watch retry streak logs once', () => {
  it('logs the first failure of a streak and not the second', () => {
    const endpoint: HostEndpoint = {url: 'http://127.0.0.1:4096', authorization: undefined}
    const types = (commands: readonly {readonly type: string}[]) => commands.map((command) => command.type)
    const cause = new Error('the watch stream ended')
    const started = transitionHost<string>(createHostState(), {type: 'started', endpoint, quitting: false})

    expect(types(started.commands)).toEqual(['subscribe-credentials', 'start-watch'])
    const first = transitionHost<string>(started.state, {type: 'watch.ended', attempt: 1, cause, quitting: false})

    expect(first.commands).toContainEqual({type: 'log-watch-retry', attempt: 1, cause})
    expect(types(first.commands)).toContain('schedule-watch-retry')
    const due = transitionHost<string>(first.state, {type: 'watch.retry-due', attempt: 2, quitting: false})

    expect(types(due.commands)).toEqual(['start-watch'])
    const second = transitionHost<string>(due.state, {type: 'watch.ended', attempt: 3, cause, quitting: false})

    expect(types(second.commands)).not.toContain('log-watch-retry')
    expect(types(second.commands)).toContain('schedule-watch-retry')
  })
})

describe('a reconnected watch reports the streak it ended', () => {
  it('stays quiet after one failure, reports after two, and starts the streak again', () => {
    const endpoint: HostEndpoint = {url: 'http://127.0.0.1:4096', authorization: undefined}
    const cause = new Error('the watch stream ended')
    const started = transitionHost<string>(createHostState(), {type: 'started', endpoint, quitting: false})
    const first = transitionHost<string>(started.state, {type: 'watch.ended', attempt: 1, cause, quitting: false})
    const due = transitionHost<string>(first.state, {type: 'watch.retry-due', attempt: 2, quitting: false})
    const quiet = transitionHost<string>(due.state, {type: 'watch.connected', attempt: 3, quitting: false})

    expect(quiet.commands).toEqual([])
    const ended = transitionHost<string>(quiet.state, {type: 'watch.ended', attempt: 3, cause, quitting: false})

    expect(ended.commands).toContainEqual({type: 'log-watch-retry', attempt: 3, cause})
    const retried = transitionHost<string>(ended.state, {type: 'watch.retry-due', attempt: 4, quitting: false})
    const again = transitionHost<string>(retried.state, {type: 'watch.ended', attempt: 5, cause, quitting: false})
    const resumed = transitionHost<string>(again.state, {type: 'watch.retry-due', attempt: 6, quitting: false})
    const reconnected = transitionHost<string>(resumed.state, {type: 'watch.connected', attempt: 7, quitting: false})

    expect(reconnected.commands).toEqual([{type: 'log-watch-reconnected', retries: 2}])
    const restarted = transitionHost<string>(reconnected.state, {
      type: 'watch.ended',
      attempt: 7,
      cause,
      quitting: false,
    })

    expect(restarted.commands).toContainEqual({type: 'log-watch-retry', attempt: 7, cause})
  })
})

describe('the listing failure streak logs once and reports on recovery', () => {
  it('logs the first failure, not the second, and reports the streak when a listing succeeds', () => {
    const endpoint: HostEndpoint = {url: 'http://127.0.0.1:4096', authorization: undefined}
    const types = (commands: readonly {readonly type: string}[]) => commands.map((command) => command.type)
    const cause = new Error('the listing failed')
    const started = transitionHost<string>(createHostState(), {type: 'started', endpoint, quitting: false})
    const first = transitionHost<string>(started.state, {type: 'relist.requested', watchAttempt: 1, quitting: false})

    expect(types(first.commands)).toEqual(['start-list'])
    const failed = transitionHost<string>(first.state, {type: 'list.failed', attempt: 2, cause, quitting: false})

    expect(failed.commands).toEqual([
      {type: 'log-list-error', cause},
      {type: 'release-first-listing', failed: true},
    ])
    const second = transitionHost<string>(failed.state, {type: 'relist.requested', watchAttempt: 1, quitting: false})
    const again = transitionHost<string>(second.state, {type: 'list.failed', attempt: 3, cause, quitting: false})

    expect(again.commands).toEqual([{type: 'release-first-listing', failed: true}])
    const third = transitionHost<string>(again.state, {type: 'relist.requested', watchAttempt: 1, quitting: false})
    const settled = transitionHost<string>(third.state, {
      type: 'list.succeeded',
      attempt: 4,
      listing: 'the listing',
      quitting: false,
    })

    expect(settled.commands).toEqual([
      {type: 'apply-listing', listing: 'the listing'},
      {type: 'release-first-listing', failed: false},
      {type: 'log-repeated-list-failures', failures: 2},
    ])
    const fourth = transitionHost<string>(settled.state, {type: 'relist.requested', watchAttempt: 1, quitting: false})
    const recovered = transitionHost<string>(fourth.state, {
      type: 'list.succeeded',
      attempt: 5,
      listing: 'the listing',
      quitting: false,
    })

    expect(types(recovered.commands)).not.toContain('log-repeated-list-failures')
  })
})

describe('stopping reports a listing streak it was holding', () => {
  it('reports the open streak on stop and nothing when none was open', () => {
    const endpoint: HostEndpoint = {url: 'http://127.0.0.1:4096', authorization: undefined}
    const cause = new Error('the listing failed')
    const started = transitionHost<string>(createHostState(), {type: 'started', endpoint, quitting: false})
    const first = transitionHost<string>(started.state, {type: 'relist.requested', watchAttempt: 1, quitting: false})
    const failed = transitionHost<string>(first.state, {type: 'list.failed', attempt: 2, cause, quitting: false})
    const second = transitionHost<string>(failed.state, {type: 'relist.requested', watchAttempt: 1, quitting: false})
    const again = transitionHost<string>(second.state, {type: 'list.failed', attempt: 3, cause, quitting: false})
    const stopped = transitionHost<string>(again.state, {type: 'stopped'})

    expect(stopped.commands).toEqual([
      {type: 'unsubscribe-credentials'},
      {type: 'cancel-watch'},
      {type: 'log-repeated-list-failures', failures: 2},
    ])
    const restarted = transitionHost<string>(stopped.state, {type: 'started', endpoint, quitting: false})
    const quiet = transitionHost<string>(restarted.state, {type: 'stopped'})

    expect(quiet.commands).toEqual([{type: 'unsubscribe-credentials'}, {type: 'cancel-watch'}])
  })
})
