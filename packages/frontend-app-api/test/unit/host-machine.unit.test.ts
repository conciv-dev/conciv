import {describe, expect, it} from 'vitest'
import {widgetPluginErrors} from '@conciv/errors'
import {createHostState, type HostCommand, type HostEvent, transitionHost} from '../../src/plugin/host-machine'

describe('plugin host', () => {
  const endpoint = {url: 'http://127.0.0.1:4096', authorization: undefined}

  function attempt(
    commands: readonly HostCommand<string>[],
    type: 'start-watch' | 'schedule-watch-retry' | 'start-list',
  ) {
    const command = commands.find((item) => item.type === type)
    if (!command || !('attempt' in command)) throw new Error(`Missing ${type}`)
    return command.attempt
  }

  function startHost() {
    let state = createHostState()

    function send(event: HostEvent<string>) {
      const next = transitionHost(state, event)
      state = next.state
      return next.commands
    }

    const started = send({type: 'started', endpoint, quitting: false})
    expect(started).toStrictEqual([{type: 'subscribe-credentials'}, {type: 'start-watch', attempt: 1, endpoint}])
    let watch = attempt(started, 'start-watch')

    function retry(cause: unknown, logged: boolean) {
      const ended = send({type: 'watch.ended', attempt: watch, cause, quitting: false})
      expect(ended).toStrictEqual([
        ...(logged ? [{type: 'log-watch-retry', attempt: watch, cause}] : []),
        {type: 'schedule-watch-retry', attempt: watch + 1, delayMs: 1_000},
      ])
      const scheduled = attempt(ended, 'schedule-watch-retry')
      const due = send({type: 'watch.retry-due', attempt: scheduled, quitting: false})
      expect(due).toStrictEqual([{type: 'start-watch', attempt: scheduled + 1, endpoint}])
      watch = attempt(due, 'start-watch')
    }

    function list() {
      const expected = state.nextAttempt
      const commands = send({type: 'relist.requested', watchAttempt: watch, quitting: false})
      expect(commands).toStrictEqual([{type: 'start-list', attempt: expected, endpoint, timeoutMs: 30_000}])
      return attempt(commands, 'start-list')
    }

    return {
      send,
      retry,
      watch: () => watch,
      state: () => state,
      connect: () => send({type: 'watch.connected', attempt: watch, quitting: false}),
      fail: (cause: unknown) => send({type: 'list.failed', attempt: list(), cause, quitting: false}),
      timeout: () => send({type: 'list.timed-out', attempt: list(), quitting: false}),
      succeed: () => send({type: 'list.succeeded', attempt: list(), listing: 'plugins', quitting: false}),
    }
  }

  describe('the watch retry streak', () => {
    it('retries every end and logs each change of cause once', () => {
      const host = startHost()
      host.retry(new Error('disconnected'), true)
      expect(host.state().retries).toBe(1)
      host.retry(new Error('disconnected'), false)
      expect(host.state().retries).toBe(2)
      host.retry(new Error('access denied'), true)
      expect(host.state().retries).toBe(3)
      host.retry(undefined, false)
      expect(host.state().retries).toBe(4)
    })

    it('recovers quietly after one failure, reports three retries and logs a new failure after recovery', () => {
      const host = startHost()
      const cause = new Error('disconnected')
      host.retry(cause, true)
      expect(host.connect()).toStrictEqual([])
      expect(host.state().retries).toBe(0)
      host.retry(cause, true)
      host.retry(cause, false)
      host.retry(cause, false)
      expect(host.connect()).toStrictEqual([{type: 'log-watch-reconnected', retries: 3}])
      expect(host.state().retries).toBe(0)
      host.retry(cause, true)
    })

    it('ignores a retired watch ending or connecting during a live retry streak', () => {
      const host = startHost()
      const retired = host.watch()
      const cause = new Error('disconnected')
      host.retry(cause, true)
      host.retry(cause, false)
      const live = host.state()
      expect(host.send({type: 'watch.ended', attempt: retired, cause, quitting: false})).toStrictEqual([])
      expect(host.state()).toBe(live)
      expect(host.send({type: 'watch.connected', attempt: retired, quitting: false})).toStrictEqual([])
      expect(host.state()).toBe(live)
      expect(host.connect()).toStrictEqual([{type: 'log-watch-reconnected', retries: 2}])
    })
  })

  describe('listing failures', () => {
    const released = {type: 'release-first-listing', failed: true}
    const applied = [
      {type: 'apply-listing', listing: 'plugins'},
      {type: 'release-first-listing', failed: false},
    ]

    it('releases every attempt, reports three failures on recovery and starts a new streak', () => {
      const host = startHost()
      const cause = new Error('listing failed')
      const first = [{type: 'log-list-error', cause}, released]
      expect(host.fail(cause)).toStrictEqual(first)
      expect(host.state().listFailures).toBe(1)
      expect(host.succeed()).toStrictEqual(applied)
      expect(host.state().listFailures).toBe(0)

      expect(host.fail(cause)).toStrictEqual(first)
      expect(host.fail(cause)).toStrictEqual([released])
      expect(host.state().listFailures).toBe(2)
      expect(host.fail(cause)).toStrictEqual([released])
      expect(host.state().listFailures).toBe(3)
      expect(host.succeed()).toStrictEqual([...applied, {type: 'log-repeated-list-failures', failures: 3}])
      expect(host.fail(cause)).toStrictEqual(first)
      expect(host.fail(cause)).toStrictEqual([released])
      expect(host.succeed()).toStrictEqual([...applied, {type: 'log-repeated-list-failures', failures: 2}])
    })

    it('logs a changed error code and a timeout even while the listing keeps failing', () => {
      const host = startHost()
      const offline = Object.assign(new Error('request failed'), {code: 'OFFLINE'})
      const denied = Object.assign(new Error('request failed'), {code: 'DENIED'})
      expect(host.fail(offline)).toStrictEqual([{type: 'log-list-error', cause: offline}, released])
      expect(host.fail(denied)).toStrictEqual([{type: 'log-list-error', cause: denied}, released])
      expect(host.timeout()).toStrictEqual([
        {type: 'cancel-list'},
        {type: 'log-list-error', cause: widgetPluginErrors.LIST_TIMED_OUT({milliseconds: 30_000})},
        released,
      ])
      expect(host.timeout()).toStrictEqual([{type: 'cancel-list'}, released])
      expect(host.succeed()).toStrictEqual([...applied, {type: 'log-repeated-list-failures', failures: 4}])
    })

    it('reports the open streak once on stop and clears it before restarting', () => {
      const host = startHost()
      const cause = new Error('listing failed')
      expect(host.fail(cause)).toStrictEqual([{type: 'log-list-error', cause}, released])
      expect(host.fail(cause)).toStrictEqual([released])
      expect(host.fail(cause)).toStrictEqual([released])
      const stopped = [{type: 'unsubscribe-credentials'}, {type: 'cancel-watch'}]
      expect(host.send({type: 'stopped'})).toStrictEqual([
        ...stopped,
        {type: 'log-repeated-list-failures', failures: 3},
      ])
      expect(host.state().listFailures).toBe(0)
      host.send({type: 'started', endpoint, quitting: false})
      expect(host.send({type: 'stopped'})).toStrictEqual(stopped)
    })
  })
})
