import type {Context} from '@conciv/frontend-plugin-api'
import type {Log} from 'evlog'
import {z} from 'zod'
import {canvasErrors} from './errors/canvas-errors.js'
import {Whiteboard} from './rpc.js'
import {WhiteboardChangeFeedMachine} from './change-feed-machine.js'
import {causeFrom} from './errors/cause.js'
import {queuedDispatch, retrying} from './lifetime.js'

export type ChangeMessage = {type: 'upsert' | 'delete'; key: string} | {type: 'reload'}
export type FeedEvent =
  | {readonly type: 'connected'}
  | {readonly type: 'changed'; readonly change: WhiteboardChangeFeedMachine.FeedChange}
type FeedSince = {readonly cursor: number; readonly changes: readonly WhiteboardChangeFeedMachine.FeedChange[]}

type ChangeSource = {
  readonly since: (cursor: number, signal: AbortSignal) => Promise<FeedSince>
  readonly follow: (signal: AbortSignal, received: (event: FeedEvent) => void) => Promise<void>
}

type Routed = {readonly table: string | undefined; readonly message: ChangeMessage}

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

export function rpcChangeSource(client: Context['client'], room: string, log: Log): ChangeSource {
  const whiteboard = client.rpc(Whiteboard)
  const decode = (event: {type: string}): readonly FeedEvent[] => {
    if (event.type === 'server.connected') return [{type: 'connected'}]
    const parsed = ChangedEvent.safeParse(event)
    if (!parsed.success) {
      log.warn({message: 'a change event did not match its schema', action: 'whiteboard', error: parsed.error.message})
      return []
    }
    if (parsed.data.data.room !== room) return []
    return [{type: 'changed', change: parsed.data.data}]
  }
  return {
    since: async (cursor, signal) => {
      try {
        return await whiteboard.since({room, cursor}, {signal})
      } catch (cause) {
        throw canvasErrors.SINCE_FAILED(causeFrom(cause))
      }
    },
    follow: async (signal, received) => {
      try {
        for await (const event of client.event.subscribe({types: ['rpc.whiteboard.changed'], signal}))
          decode(event).forEach(received)
      } catch (cause) {
        throw canvasErrors.EVENTS_STOPPED(causeFrom(cause))
      }
    },
  }
}

export function makeChangeFeed(source: ChangeSource, options: {retryMs: number; log: Log; signal: AbortSignal}) {
  const {log, signal} = options
  const start = WhiteboardChangeFeedMachine.startChangeFeed()
  const followers = new Set<(routed: Routed) => void>()
  const opened = Promise.withResolvers<void>()
  let state = start.state
  let reads = new AbortController()
  let follow = new AbortController()

  const replace = (current: AbortController): AbortController => {
    current.abort()
    return new AbortController()
  }

  const since = (cursor: number, read: AbortSignal) =>
    retrying(() => source.since(cursor, read), {
      baseMs: options.retryMs,
      signal: read,
      failed: (error) =>
        log.warn({message: 'the change feed could not be read; retrying', action: 'whiteboard', error}),
    })

  const publish = (routed: readonly Routed[]): void =>
    routed.forEach((item) => followers.forEach((received) => received(item)))

  const readThen = async (
    cursor: number,
    next: (read: FeedSince) => WhiteboardChangeFeedMachine.ChangeFeedEvent,
  ): Promise<void> => {
    reads = replace(reads)
    const read = AbortSignal.any([signal, reads.signal])
    const result = await since(cursor, read)
    if (result && !read.aborted) dispatch(next(result))
  }

  const followEvents = async (): Promise<void> => {
    follow = replace(follow)
    const following = AbortSignal.any([signal, follow.signal])
    try {
      await source.follow(following, dispatch)
    } catch (stopped) {
      if (following.aborted) return
      log.warn({message: 'the change events stopped; reloading the tables', action: 'whiteboard', error: stopped})
    }
    if (!following.aborted) dispatch({type: 'streamStopped'})
  }

  const run = (effect: WhiteboardChangeFeedMachine.ChangeFeedEffect): void => {
    if (effect.type === 'readPosition')
      return void readThen(LATEST, (read) => ({type: 'positionRead', attempt: effect.attempt, cursor: read.cursor}))
    if (effect.type === 'readSince')
      return void readThen(effect.cursor, (read) => ({
        type: 'sinceRead',
        attempt: effect.attempt,
        changes: read.changes,
      }))
    if (effect.type === 'route')
      return publish(
        effect.changes.map((change) => ({table: change.table, message: {type: change.type, key: change.key}})),
      )
    if (effect.type === 'reload') return publish([{table: undefined, message: {type: 'reload'}}])
    if (effect.type === 'opened') return opened.resolve()
    void followEvents()
  }

  const dispatch = queuedDispatch<WhiteboardChangeFeedMachine.ChangeFeedEvent>((event) => {
    const transition = WhiteboardChangeFeedMachine.transitionChangeFeed(state, event)
    state = transition.state
    transition.effects.forEach(run)
  })

  start.effects.forEach(run)
  signal.addEventListener('abort', () => dispatch({type: 'disposed'}), {once: true})

  return {
    opened: opened.promise,
    follow: (table: string, received: (message: ChangeMessage) => void): (() => void) => {
      const follower = (item: Routed): void => {
        if (item.table === undefined || item.table === table) received(item.message)
      }
      followers.add(follower)
      return () => followers.delete(follower)
    },
  }
}

export type ChangeFeed = ReturnType<typeof makeChangeFeed>
