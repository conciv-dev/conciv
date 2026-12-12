import {delay, noop} from 'es-toolkit'
import {createSignal, type Accessor} from 'solid-js'
import type {Context} from '@conciv/frontend-plugin-api'
import type {Log} from 'evlog'
import {z} from 'zod'
import {Whiteboard} from './rpc.js'
import {cursorEvent, type CursorEvent} from './rows.js'

const CURSOR_EVENT = 'rpc.whiteboard.cursor'
const CURSOR_STALE_MS = 15_000
const AGENT_COLOR = '#8a86e8'
const RESUBSCRIBE_MS = 1_000
const CursorMoved = z.object({type: z.literal(CURSOR_EVENT), data: cursorEvent})

export type LiveCursors = {
  readonly cursors: Accessor<readonly CursorEvent[]>
  readonly drawAt: (point: {x: number; y: number}) => void
}

const freshCursors = (cursors: readonly CursorEvent[], moved: CursorEvent): readonly CursorEvent[] => [
  ...cursors.filter((cursor) => cursor.peerId !== moved.peerId && moved.lastSeen - cursor.lastSeen < CURSOR_STALE_MS),
  moved,
]

export function makeLiveCursors(client: Context['client'], room: string, log: Log, signal: AbortSignal): LiveCursors {
  const [cursors, setCursors] = createSignal<readonly CursorEvent[]>([])
  const whiteboard = client.rpc(Whiteboard)

  const received = (event: {type: string}): void => {
    if (event.type !== CURSOR_EVENT) return
    const parsed = CursorMoved.safeParse(event)
    if (!parsed.success)
      return log.warn({
        message: '[whiteboard] a cursor event did not match its schema',
        action: 'whiteboard',
        error: parsed.error,
      })
    if (parsed.data.data.room !== room) return
    setCursors((current) => freshCursors(current, parsed.data.data))
  }

  const follow = async (): Promise<void> => {
    while (!signal.aborted) {
      try {
        for await (const event of client.event.subscribe({types: [CURSOR_EVENT], signal})) received(event)
        return
      } catch (error) {
        if (signal.aborted) return
        log.warn({message: '[whiteboard] the cursor events stopped; following again', action: 'whiteboard', error})
        await delay(RESUBSCRIBE_MS, {signal}).catch(noop)
      }
    }
  }
  void follow()

  const drawAt = (point: {x: number; y: number}): void =>
    void whiteboard['cursor.move']({
      room,
      cursor: {
        peerId: `agent:${room}`,
        kind: 'agent',
        name: 'drawing…',
        color: AGENT_COLOR,
        x: point.x,
        y: point.y,
        lastSeen: Date.now(),
      },
    }).catch((error: unknown) =>
      log.warn({message: '[whiteboard] the drawing cursor was not shared', action: 'whiteboard', error}),
    )

  return {cursors, drawAt}
}
