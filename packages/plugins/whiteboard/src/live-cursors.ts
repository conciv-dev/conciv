import {z} from 'zod'
import {EvlogError} from 'evlog'
import {Whiteboard} from './rpc.js'
import {delay, noop} from 'es-toolkit'
import {clientErrors} from '@conciv/errors'
import {useWhiteboardRoom} from './room.js'
import {cursorEvent, type CursorEvent} from './rows.js'
import {type Accessor, createSignal, onCleanup} from 'solid-js'
import {type BaseContext, type Context, createSimpleContext, usePlugin} from '@conciv/frontend-plugin-api'

const CURSOR_EVENT = 'rpc.whiteboard.cursor'
const CURSOR_STALE_MS = 15_000
const CURSOR_FOLLOW_AGAIN_MS = 1_000
const CURSOR_SILENT_ATTEMPTS = 10
const AGENT_COLOR = '#8a86e8'
const CursorMoved = z.object({type: z.literal(CURSOR_EVENT), data: cursorEvent})

type LiveCursors = {
  readonly cursors: Accessor<readonly CursorEvent[]>
  readonly drawAt: (point: {x: number; y: number}) => void
}

const overflowed = (error: unknown): boolean =>
  EvlogError.isEvlogError(error) && error.code === clientErrors.SUBSCRIBER_OVERFLOW.code

const freshCursors = (cursors: readonly CursorEvent[], moved: CursorEvent): readonly CursorEvent[] => [
  ...cursors.filter((cursor) => cursor.peerId !== moved.peerId && moved.lastSeen - cursor.lastSeen < CURSOR_STALE_MS),
  moved,
]

function createLiveCursors(input: {
  readonly client: Context['client']
  readonly room: string
  readonly log: BaseContext['log']
}): LiveCursors {
  const [cursors, setCursors] = createSignal<readonly CursorEvent[]>([])
  const whiteboard = input.client.rpc(Whiteboard)
  const closing = new AbortController()

  const received = (event: {type: string}): void => {
    if (event.type !== CURSOR_EVENT) return
    const parsed = CursorMoved.safeParse(event)

    if (!parsed.success) {
      input.log.warn({message: 'a cursor event did not match its schema', action: 'whiteboard', error: parsed.error})
      return
    }
    if (parsed.data.data.room !== input.room) return
    setCursors((current) => freshCursors(current, parsed.data.data))
  }

  const reportStop = (error: unknown): void => {
    if (overflowed(error))
      return input.log.warn({
        message: 'the cursor events outran this page, so its subscriber was dropped; following again',
        action: 'whiteboard',
        error,
      })
    input.log.warn({message: 'the cursor events stopped; following again', action: 'whiteboard', error})
  }

  const followOnce = async (): Promise<boolean> => {
    let delivered = false
    try {
      for await (const event of input.client.event.subscribe({types: [CURSOR_EVENT], signal: closing.signal})) {
        if (closing.signal.aborted) return delivered
        delivered = true
        received(event)
      }
    } catch (error) {
      if (closing.signal.aborted) return delivered
      reportStop(error)
    }
    return delivered
  }

  const follow = async (): Promise<void> => {
    let silent = 0

    while (!closing.signal.aborted) {
      silent = (await followOnce()) ? 0 : silent + 1

      if (silent === CURSOR_SILENT_ATTEMPTS)
        return input.log.error({
          message: 'the cursor events never came back, so this canvas stops following them',
          action: 'whiteboard',
          attempts: silent,
        })
      await delay(CURSOR_FOLLOW_AGAIN_MS, {signal: closing.signal}).catch(noop)
    }
  }

  const drawAt = (point: {x: number; y: number}): void => {
    void whiteboard['cursor.move'](
      {
        room: input.room,
        cursor: {
          peerId: `agent:${input.room}`,
          kind: 'agent',
          name: 'drawing…',
          color: AGENT_COLOR,
          x: point.x,
          y: point.y,
          lastSeen: Date.now(),
        },
      },
      {signal: closing.signal},
    ).catch((error: unknown) => {
      if (!closing.signal.aborted)
        input.log.warn({message: 'the drawing cursor was not shared', action: 'whiteboard', error})
    })
  }

  onCleanup(() => closing.abort())
  void follow()

  return {cursors, drawAt}
}

export const {use: useLiveCursors, provider: LiveCursorsProvider} = createSimpleContext({
  name: 'LiveCursors',
  init: (): LiveCursors => {
    const {client, room} = useWhiteboardRoom()
    return createLiveCursors({client, room, log: usePlugin().log})
  },
})
