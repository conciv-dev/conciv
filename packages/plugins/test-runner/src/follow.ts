import {onCleanup, type Accessor} from 'solid-js'
import {createStore, reconcile} from 'solid-js/store'
import type {Context} from '@conciv/frontend-plugin-api'
import {TestRunner} from './rpc.js'
import {TestEventSchema} from './events.js'
import {TestRunnerFollowMachine} from './follow-machine.js'
import {initialRunView, transitionRunView, type RunView, type RunViewAction} from './run-state.js'
import {causeFrom, testRunnerErrors} from './errors/errors.js'

type Client = Context['client']

const TEST_EVENT = 'rpc.test-runner.event'

function decodeEvent(event: {readonly type: string; readonly data?: unknown}): TestRunnerFollowMachine.FollowEvent {
  if (event.type === 'server.connected') return {type: 'server-connected'}
  const parsed = TestEventSchema.safeParse(event.data)
  return parsed.success ? {type: 'event', event: parsed.data} : {type: 'event-invalid', error: parsed.error}
}

async function followTestRun(
  client: Client,
  log: Context['log'],
  apply: (action: RunViewAction) => void,
  signal: AbortSignal,
): Promise<void> {
  let state = TestRunnerFollowMachine.createFollowState()
  let reads = new AbortController()
  let dispatching = false
  const queued: TestRunnerFollowMachine.FollowEvent[] = []

  const read = async (attempt: number, readSignal: AbortSignal) => {
    try {
      const runner = client.rpc(TestRunner)
      const status = await runner.status(undefined, {signal: readSignal})
      const current = await runner.current(undefined, {signal: readSignal})
      if (!readSignal.aborted) dispatch({type: 'read-done', attempt, status, current})
    } catch (cause) {
      if (!readSignal.aborted)
        dispatch({type: 'read-failed', attempt, error: testRunnerErrors.RUN_READ_FAILED(causeFrom(cause))})
    }
  }

  const perform = (effect: TestRunnerFollowMachine.FollowEffect): void => {
    if (effect.type === 'apply') apply(effect.action)
    else if (effect.type === 'log')
      log.error({
        message: 'following the test run failed',
        plugin: 'test-runner',
        detail: effect.message,
        error: effect.error,
      })
    else {
      reads.abort()
      reads = new AbortController()
      void read(effect.attempt, AbortSignal.any([signal, reads.signal]))
    }
  }

  const dispatch = (event: TestRunnerFollowMachine.FollowEvent): void => {
    queued.push(event)
    if (dispatching) return
    dispatching = true
    try {
      for (let next = queued.shift(); next !== undefined; next = queued.shift()) {
        const transition = TestRunnerFollowMachine.transitionFollow(state, next)
        state = transition.state
        transition.effects.forEach(perform)
      }
    } finally {
      dispatching = false
    }
  }

  signal.addEventListener(
    'abort',
    () => {
      dispatch({type: 'disposed'})
      reads.abort()
    },
    {once: true},
  )
  try {
    for await (const event of client.event.subscribe({types: [TEST_EVENT], signal})) dispatch(decodeEvent(event))
  } catch (cause) {
    if (!signal.aborted) dispatch({type: 'stream-failed', error: testRunnerErrors.EVENTS_FAILED(causeFrom(cause))})
  }
}

export function followRunView(client: Client, log: Context['log']): Accessor<RunView> {
  const [store, setStore] = createStore<{view: RunView}>({view: structuredClone(initialRunView)})
  const lifetime = new AbortController()
  const view = {current: initialRunView}
  onCleanup(() => lifetime.abort())
  void followTestRun(
    client,
    log,
    (action) => {
      view.current = transitionRunView(view.current, action)
      setStore('view', reconcile(structuredClone(view.current), {key: 'id'}))
    },
    lifetime.signal,
  )
  return () => store.view
}
