import {z} from 'zod'
import {Whiteboard} from './rpc.js'
import {causeFrom} from './errors/cause.js'
import {delay, isEqual, noop} from 'es-toolkit'
import {canvasErrors} from './errors/canvas-errors.js'
import {batch, createSignal, onCleanup, untrack} from 'solid-js'
import {WhiteboardChangeFeedMachine} from './change-feed-machine.js'
import type {BaseContext, Context} from '@conciv/frontend-plugin-api'
import {isCancelledError, type PluginQueryKey, usePlugin, useQueryClient} from '@conciv/frontend-plugin-api'

export type ChangeMessage = {type: 'upsert' | 'delete'; key: string} | {type: 'reload'}
export type FeedEvent =
  | {readonly type: 'connected'}
  | {readonly type: 'changed'; readonly change: WhiteboardChangeFeedMachine.FeedChange}

type ChangeSource = {
  readonly room: string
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
    room,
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

const feedQuery = <Value>(
  query: Context['query'],
  room: string,
  question: readonly ['position'] | readonly ['since', number],
  ask: (signal: AbortSignal) => Promise<Value>,
  retryMs: number,
) =>
  query('change-feed', {
    input: {room, question},
    queryFn: ({signal}) => ask(signal),
    networkMode: 'always',
    staleTime: 0,
    gcTime: 0,
    retry: () => true,
    retryDelay: (failures: number) => jittered(Math.min(retryMs * 2 ** failures, RETRY_MAX_WAIT_MS)),
  })

type Follower = {readonly table: string; readonly apply: (message: ChangeMessage) => void}

export type ChangeFeed = {
  readonly opened: Promise<void>
  readonly follow: (table: string, apply: (message: ChangeMessage) => void) => () => void
}

export function createChangeFeed(
  source: ChangeSource,
  input: {readonly retryMs: number; readonly log: BaseContext['log']},
): ChangeFeed {
  const queryClient = useQueryClient()
  const start = WhiteboardChangeFeedMachine.startChangeFeed()
  const [state, setState] = createSignal(start.state)
  const followers = new Set<Follower>()
  const opened = Promise.withResolvers<void>()
  const {query} = usePlugin()
  const roomKey = query.key('change-feed', {room: source.room})
  let readingKey: PluginQueryKey | undefined
  let following: AbortController | undefined
  let silent = 0

  const route = (table: string | undefined, message: ChangeMessage): void => {
    for (const follower of followers) {
      if (table === undefined || follower.table === table) follower.apply(message)
    }
  }

  const stopReading = (): void => {
    if (readingKey) void queryClient.cancelQueries({queryKey: readingKey, exact: true})
    readingKey = undefined
  }

  const read = <Value>(query: ReturnType<typeof feedQuery<Value>>, answer: (value: Value) => void): void => {
    if (!isEqual(readingKey, query.queryKey)) stopReading()
    readingKey = query.queryKey
    void queryClient
      .fetchQuery(query)
      .then(answer)
      .catch((error: unknown) => {
        if (isCancelledError(error)) return
        input.log.error({message: 'a change feed read could not be applied', action: 'whiteboard', error})
      })
  }

  const followAgainMs = (): number =>
    jittered(Math.min(input.retryMs * 2 ** Math.max(silent - 1, 0), RETRY_MAX_WAIT_MS))

  const consume = async (controller: AbortController): Promise<void> => {
    let delivered = false
    try {
      for await (const event of source.events(controller.signal)) {
        if (controller.signal.aborted) return
        delivered = true
        dispatch(event)
      }
    } catch (error) {
      if (controller.signal.aborted) return
      input.log.warn({message: 'the change events stopped; reloading the tables', action: 'whiteboard', error})
    }
    if (controller.signal.aborted) return
    silent = delivered ? 0 : silent + 1
    dispatch({type: 'streamStopped'})
  }

  const follow = async (controller: AbortController, again: boolean): Promise<void> => {
    if (again) {
      await delay(followAgainMs(), {signal: controller.signal}).catch(noop)
      if (controller.signal.aborted) return
    }
    await consume(controller)
  }

  const subscribe = (): void => {
    const previous = following
    previous?.abort()
    const controller = new AbortController()
    following = controller
    void follow(controller, previous !== undefined)
  }

  const run = (effect: WhiteboardChangeFeedMachine.ChangeFeedEffect): void => {
    if (effect.type === 'readPosition')
      return read(feedQuery(query, source.room, ['position'], source.position, input.retryMs), ({cursor}) =>
        dispatch({type: 'positionRead', attempt: effect.attempt, cursor}),
      )
    if (effect.type === 'readSince')
      return read(
        feedQuery(
          query, source.room,
          ['since', effect.cursor],
          (signal) => source.since(effect.cursor, signal),
          input.retryMs,
        ),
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

    batch(() => {
      if (next.state !== previous) setState(next.state)
      for (const effect of next.effects) run(effect)
    })
  }

  onCleanup(() => {
    dispatch({type: 'disposed'})
    stopReading()
    following?.abort()
    followers.clear()
    queryClient.removeQueries({queryKey: roomKey})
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
