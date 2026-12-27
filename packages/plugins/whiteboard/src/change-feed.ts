import {createSignal, onCleanup, untrack, type Accessor} from 'solid-js'
import {isCancelledError, queryOptions, useQueryClient} from '@conciv/client'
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
type FeedSince = {readonly cursor: number; readonly changes: readonly WhiteboardChangeFeedMachine.FeedChange[]}

type ChangeSource = {
  readonly room: string
  readonly since: (cursor: number, signal: AbortSignal) => Promise<FeedSince>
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

const LATEST = Number.MAX_SAFE_INTEGER
const RETRY_MAX_WAIT_MS = 10_000
const RETRY_JITTER = 0.2
const SINCE_KEY = ['@conciv/plugin-whiteboard', 'change-feed']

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
    since: async (cursor, signal) => {
      try {
        return await whiteboard.since({room, cursor}, {signal})
      } catch (cause) {
        throw canvasErrors.SINCE_FAILED(causeFrom(cause))
      }
    },
    events,
  }
}

const jittered = (delayMs: number): number => delayMs * (1 - RETRY_JITTER + Math.random() * RETRY_JITTER * 2)

function sinceQuery(
  source: ChangeSource,
  request: {readonly attempt: number; readonly cursor: number},
  retryMs: number,
) {
  return queryOptions({
    queryKey: [...SINCE_KEY, source.room, request.attempt, request.cursor],
    queryFn: (context) => source.since(request.cursor, context.signal),
    networkMode: 'always',
    staleTime: 0,
    gcTime: 0,
    retry: () => true,
    retryDelay: (failures: number) => jittered(Math.min(retryMs * 2 ** failures, RETRY_MAX_WAIT_MS)),
  })
}

type Follower = {readonly table: string; readonly apply: (message: ChangeMessage) => void}

export type ChangeFeed = {
  readonly state: Accessor<WhiteboardChangeFeedMachine.ChangeFeedState>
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
  const roomKey = [...SINCE_KEY, source.room]
  let reading: AbortController | undefined
  let readingKey: readonly unknown[] | undefined
  let following: AbortController | undefined
  let disposed = false

  const route = (table: string | undefined, message: ChangeMessage): void => {
    for (const follower of followers) {
      if (table === undefined || follower.table === table) follower.apply(message)
    }
  }

  const stopReading = (): void => {
    reading?.abort()
    reading = undefined
    if (readingKey) void queryClient.cancelQueries({queryKey: readingKey, exact: true})
    readingKey = undefined
  }

  const read = (attempt: number, cursor: number, answer: (value: FeedSince) => void): void => {
    stopReading()
    const query = sinceQuery(source, {attempt, cursor}, input.retryMs)
    const controller = new AbortController()
    reading = controller
    readingKey = query.queryKey
    const done = (): void => {
      if (reading !== controller) return
      reading = undefined
      readingKey = undefined
    }
    void queryClient.fetchQuery(query).then(
      (value) => {
        const mine = reading === controller
        done()
        if (mine && !controller.signal.aborted) answer(value)
      },
      (error: unknown) => {
        const mine = reading === controller
        done()
        if (!mine || controller.signal.aborted || isCancelledError(error)) return
        input.log.error({message: 'the change feed could not be read', action: 'whiteboard', error})
      },
    )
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
      return read(effect.attempt, LATEST, (value) =>
        dispatch({type: 'positionRead', attempt: effect.attempt, cursor: value.cursor}),
      )
    if (effect.type === 'readSince')
      return read(effect.attempt, effect.cursor, (value) =>
        dispatch({type: 'sinceRead', attempt: effect.attempt, changes: value.changes}),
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
    if (disposed) return
    const previous = untrack(state)
    const next = WhiteboardChangeFeedMachine.transitionChangeFeed(previous, event)

    if (next.state !== previous) setState(next.state)
    for (const effect of next.effects) run(effect)
  }

  onCleanup(() => {
    dispatch({type: 'disposed'})
    disposed = true
    stopReading()
    following?.abort()
    followers.clear()
    queryClient.removeQueries({queryKey: roomKey})
    opened.resolve()
  })

  for (const effect of start.effects) run(effect)

  return {
    state,
    opened: opened.promise,
    follow: (table, apply) => {
      const follower: Follower = {table, apply}
      followers.add(follower)
      return () => void followers.delete(follower)
    },
  }
}
