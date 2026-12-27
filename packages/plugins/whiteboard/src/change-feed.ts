import {createSignal, onCleanup, untrack} from 'solid-js'
import {delay, noop} from 'es-toolkit'
import type {BaseContext, Context} from '@conciv/frontend-plugin-api'
import {z} from 'zod'
import {canvasErrors} from './errors/canvas-errors.js'
import {Whiteboard} from './rpc.js'
import {WhiteboardChangeFeedMachine} from './change-feed-machine.js'
import {causeFrom} from './errors/cause.js'

export type ChangeMessage = {type: 'upsert' | 'delete'; key: string} | {type: 'reload'}
export type FeedEvent =
  | {readonly type: 'connected'}
  | {readonly type: 'changed'; readonly change: WhiteboardChangeFeedMachine.FeedChange}

type ChangeSource = {
  readonly position: (signal: AbortSignal) => Promise<{readonly cursor: number}>
  readonly since: (
    cursor: number,
    signal: AbortSignal,
  ) => Promise<{readonly changes: readonly WhiteboardChangeFeedMachine.FeedChange[]}>
  readonly events: (signal: AbortSignal) => AsyncIterable<FeedEvent>
}

const ChangedEvent = z.object({
  type: z.literal('rpc.whiteboard.changed'),
  data: z.object({
    room: z.string(),
    table: z.string(),
    key: z.string(),
    type: z.enum(['upsert', 'delete']),
    cursor: z.number(),
  }),
})

const RETRY_MAX_WAIT_MS = 10_000
const RETRY_JITTER = 0.2

export function rpcChangeSource(client: Context['client'], room: string, log: BaseContext['log']): ChangeSource {
  const whiteboard = client.rpc(Whiteboard)
  const events = async function* (signal: AbortSignal): AsyncGenerator<FeedEvent> {
    try {
      for await (const event of client.event.subscribe({types: ['rpc.whiteboard.changed'], signal})) {
        if (event.type === 'server.connected') {
          yield {type: 'connected'}
          continue
        }
        const parsed = ChangedEvent.safeParse(event)

        if (!parsed.success) {
          log.warn({message: 'a change event did not match its schema', action: 'whiteboard', error: parsed.error})
          continue
        }
        if (parsed.data.data.room !== room) continue
        yield {type: 'changed', change: parsed.data.data}
      }
    } catch (cause) {
      throw canvasErrors.EVENTS_STOPPED(causeFrom(cause))
    }
  }
  return {
    position: async (signal) => {
      try {
        return await whiteboard.position({room}, {signal})
      } catch (cause) {
        if (signal.aborted) throw cause
        throw canvasErrors.POSITION_FAILED(causeFrom(cause))
      }
    },
    since: async (cursor, signal) => {
      try {
        return await whiteboard.since({room, cursor}, {signal})
      } catch (cause) {
        if (signal.aborted) throw cause
        throw canvasErrors.SINCE_FAILED(causeFrom(cause))
      }
    },
    events,
  }
}

const jittered = (delayMs: number): number => delayMs * (1 - RETRY_JITTER + Math.random() * RETRY_JITTER * 2)

type Follower = {readonly table: string; readonly apply: (message: ChangeMessage) => void}

export type ChangeFeed = {
  readonly opened: Promise<void>
  readonly follow: (table: string, apply: (message: ChangeMessage) => void) => () => void
}

export function createChangeFeed(
  source: ChangeSource,
  input: {readonly retryMs: number; readonly log: BaseContext['log']},
): ChangeFeed {
  const start = WhiteboardChangeFeedMachine.startChangeFeed()
  const [state, setState] = createSignal(start.state)
  const followers = new Set<Follower>()
  const opened = Promise.withResolvers<void>()
  let reading: AbortController | undefined
  let following: AbortController | undefined

  const route = (table: string | undefined, message: ChangeMessage): void => {
    for (const follower of followers) {
      if (table === undefined || follower.table === table) follower.apply(message)
    }
  }

  const attemptRead = async <Value>(
    work: (signal: AbortSignal) => Promise<Value>,
    signal: AbortSignal,
    failures: number,
  ): Promise<{readonly value: Value} | undefined> => {
    try {
      return {value: await work(signal)}
    } catch (error) {
      if (signal.aborted) return undefined
      if (failures === 0)
        input.log.warn({message: 'the change feed could not be read; retrying', action: 'whiteboard', error})
      await delay(jittered(Math.min(input.retryMs * 2 ** failures, RETRY_MAX_WAIT_MS)), {signal}).catch(noop)
      return undefined
    }
  }

  const keepReading = async <Value>(
    work: (signal: AbortSignal) => Promise<Value>,
    answer: (value: Value) => void,
    signal: AbortSignal,
  ): Promise<void> => {
    for (let failures = 0; !signal.aborted; failures += 1) {
      const answered = await attemptRead(work, signal, failures)
      if (answered) return answer(answered.value)
    }
  }

  const read = <Value>(work: (signal: AbortSignal) => Promise<Value>, answer: (value: Value) => void): void => {
    reading?.abort()
    const controller = new AbortController()
    reading = controller
    void keepReading(work, answer, controller.signal).catch((error: unknown) => {
      input.log.error({message: 'a change feed read could not be applied', action: 'whiteboard', error})
    })
  }

  const consume = async (controller: AbortController): Promise<void> => {
    try {
      for await (const event of source.events(controller.signal)) {
        if (controller.signal.aborted) return
        dispatch(event)
      }
    } catch (error) {
      if (controller.signal.aborted) return
      input.log.warn({message: 'the change events stopped; reloading the tables', action: 'whiteboard', error})
    }
    if (!controller.signal.aborted) dispatch({type: 'streamStopped'})
  }

  const subscribe = (): void => {
    following?.abort()
    const controller = new AbortController()
    following = controller
    void consume(controller)
  }

  const run = (effect: WhiteboardChangeFeedMachine.ChangeFeedEffect): void => {
    if (effect.type === 'readPosition')
      return read(source.position, ({cursor}) => dispatch({type: 'positionRead', attempt: effect.attempt, cursor}))
    if (effect.type === 'readSince')
      return read(
        (signal) => source.since(effect.cursor, signal),
        ({changes}) => dispatch({type: 'sinceRead', attempt: effect.attempt, changes}),
      )
    if (effect.type === 'route') {
      for (const change of effect.changes) route(change.table, {type: change.type, key: change.key})
      return
    }
    if (effect.type === 'reload') return route(undefined, {type: 'reload'})
    if (effect.type === 'opened') return opened.resolve()
    subscribe()
  }

  const dispatch = (event: WhiteboardChangeFeedMachine.ChangeFeedEvent): void => {
    const previous = untrack(state)
    const next = WhiteboardChangeFeedMachine.transitionChangeFeed(previous, event)

    if (next.state !== previous) setState(next.state)
    for (const effect of next.effects) run(effect)
  }

  onCleanup(() => {
    dispatch({type: 'disposed'})
    reading?.abort()
    following?.abort()
    followers.clear()
    opened.resolve()
  })

  for (const effect of start.effects) run(effect)

  return {
    opened: opened.promise,
    follow: (table, apply) => {
      const follower: Follower = {table, apply}
      followers.add(follower)
      return () => void followers.delete(follower)
    },
  }
}
