import {TestRunner} from './rpc.js'
import {TestEventSchema} from './events.js'
import {type Accessor, onCleanup} from 'solid-js'
import {createStore, reconcile} from 'solid-js/store'
import {createFollowDispatch} from './follow-dispatch.js'
import {causeFrom, testRunnerErrors} from './errors/errors.js'
import type {FollowEffect, FollowEvent} from './follow-machine.js'
import {initialRunView, type RunView, transitionRunView} from './run-state.js'
import {type Context, createKeyed, usePlugin} from '@conciv/frontend-plugin-api'

type Client = Context['client']

const TEST_EVENT = 'rpc.test-runner.event'

function decodeEvent(event: {readonly type: string; readonly data?: unknown}): FollowEvent {
  if (event.type === 'server.connected') return {type: 'server-connected'}
  const parsed = TestEventSchema.safeParse(event.data)
  return parsed.success ? {type: 'event', event: parsed.data} : {type: 'event-invalid', error: parsed.error}
}

export function followRunView(readClient: Accessor<Client | undefined>): Accessor<RunView> {
  const ctx = usePlugin()
  const [store, setStore] = createStore<{view: RunView}>({view: {...initialRunView}})

  const follow = (client: Client) => {
    const subscription = new AbortController()
    const lifetime = AbortSignal.any([ctx.signal, subscription.signal])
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

    const perform = (effect: FollowEffect): void | Promise<void> => {
      if (lifetime.aborted) return
      if (effect.type === 'apply') {
        setStore('view', (view) => {
          const next = transitionRunView(view, effect.action)
          return reconcile(next)(view)
        })
        return
      }
      if (effect.type === 'log')
        return ctx.log.error({
          message: 'following the test run failed',
          action: 'test-runner',
          plugin: ctx.id,
          detail: effect.message,
          error: effect.error,
        })
      reading?.abort()
      reading = new AbortController()
      return readRun(effect.attempt, AbortSignal.any([lifetime, reading.signal]))
    }

    const report = (error: unknown) =>
      ctx.log.error({message: 'a test run update could not be applied', action: 'test-runner', plugin: ctx.id, error})
    const dispatch = createFollowDispatch(perform, report)

    const dispose = () => {
      if (subscription.signal.aborted) return
      dispatch({type: 'disposed'})
      subscription.abort()
      reading?.abort()
    }

    const subscribe = async () => {
      try {
        for await (const event of client.event.subscribe({types: [TEST_EVENT], signal: lifetime})) {
          if (lifetime.aborted) return
          dispatch(decodeEvent(event))
        }
      } catch (cause) {
        if (!lifetime.aborted)
          dispatch({type: 'stream-failed', error: testRunnerErrors.EVENTS_FAILED(causeFrom(cause))})
      } finally {
        dispose()
      }
    }

    onCleanup(() => {
      dispose()
      setStore('view', reconcile(initialRunView))
    })
    void subscribe().catch(report)
  }

  createKeyed(readClient, follow)
  return () => store.view
}
