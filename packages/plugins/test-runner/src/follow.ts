import {TestRunner} from './rpc.js'
import {TestEventSchema} from './events.js'
import {createStore, reconcile} from 'solid-js/store'
import {type Accessor, batch, onCleanup} from 'solid-js'
import {TestRunnerFollowMachine} from './follow-machine.js'
import {causeFrom, testRunnerErrors} from './errors/errors.js'
import {initialRunView, type RunView, transitionRunView} from './run-state.js'
import {type Context, createKeyed, usePlugin} from '@conciv/frontend-plugin-api'

type Client = Context['client']

const TEST_EVENT = 'rpc.test-runner.event'

function decodeEvent(event: {readonly type: string; readonly data?: unknown}): TestRunnerFollowMachine.FollowEvent {
  if (event.type === 'server.connected') return {type: 'server-connected'}
  const parsed = TestEventSchema.safeParse(event.data)
  return parsed.success ? {type: 'event', event: parsed.data} : {type: 'event-invalid', error: parsed.error}
}

export function followRunView(readClient: Accessor<Client | undefined>): Accessor<RunView> {
  const {log} = usePlugin()
  const [store, setStore] = createStore<{view: RunView}>({view: {...initialRunView}})

  const follow = (client: Client) => {
    const machine = {state: TestRunnerFollowMachine.createFollowState()}
    const queue: TestRunnerFollowMachine.FollowEvent[] = []
    const subscription = new AbortController()
    let reading: AbortController | undefined

    const readRun = async (attempt: number, signal: AbortSignal) => {
      try {
        const runner = client.rpc(TestRunner)
        const status = await runner.status(undefined, {signal})
        if (signal.aborted) return
        const current = await runner.current(undefined, {signal})
        if (!signal.aborted) dispatch({type: 'read-done', attempt, status, current})
      } catch (cause) {
        if (signal.aborted) return
        dispatch({type: 'read-failed', attempt, error: testRunnerErrors.RUN_READ_FAILED(causeFrom(cause))})
      }
    }

    const perform = (effect: TestRunnerFollowMachine.FollowEffect): void => {
      if (effect.type === 'apply') {
        setStore('view', (view) => {
          const next = transitionRunView(view, effect.action)
          return reconcile(next)(view)
        })
        return
      }
      if (effect.type === 'log')
        return log.error({
          message: 'following the test run failed',
          plugin: 'test-runner',
          detail: effect.message,
          error: effect.error,
        })
      reading?.abort()
      reading = new AbortController()
      void readRun(effect.attempt, reading.signal)
    }

    const dispatch = (event: TestRunnerFollowMachine.FollowEvent): void => {
      if (queue.push(event) > 1) return
      try {
        for (const pending of queue) {
          const next = TestRunnerFollowMachine.transitionFollow(machine.state, pending)
          machine.state = next.state
          batch(() => next.effects.forEach(perform))
        }
      } catch (error) {
        log.error({message: 'a test run update could not be applied', plugin: 'test-runner', error})
      } finally {
        queue.length = 0
      }
    }

    const dispose = () => {
      if (subscription.signal.aborted) return
      dispatch({type: 'disposed'})
      subscription.abort()
      reading?.abort()
    }

    const subscribe = async () => {
      const {signal} = subscription
      try {
        for await (const event of client.event.subscribe({types: [TEST_EVENT], signal})) dispatch(decodeEvent(event))
      } catch (cause) {
        if (!signal.aborted) dispatch({type: 'stream-failed', error: testRunnerErrors.EVENTS_FAILED(causeFrom(cause))})
      } finally {
        dispose()
      }
    }

    onCleanup(() => {
      dispose()
      setStore('view', reconcile(initialRunView))
    })
    void subscribe()
  }

  createKeyed(readClient, follow)
  return () => store.view
}
