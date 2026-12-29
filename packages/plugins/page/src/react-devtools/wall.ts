import {createMemo, from, type Accessor} from 'solid-js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {z} from 'zod'
import {FRAME_FAILED, FRAME_READY} from './messages.js'

const OPERATIONS = 'operations'

const Envelope = z.object({event: z.string(), payload: z.unknown().optional()})

const FrameReport = z.discriminatedUnion('event', [
  z.object({event: z.literal(FRAME_READY)}),
  z.object({event: z.literal(FRAME_FAILED), payload: z.string()}),
])

export type WallState = {
  readonly ready: boolean
  readonly tree: boolean
  readonly failure: string | undefined
}

export const WAITING: WallState = {ready: false, tree: false, failure: undefined}

function fromFrame(previous: WallState, data: unknown): WallState {
  const report = FrameReport.safeParse(data)
  if (!report.success) return previous
  if (report.data.event === FRAME_FAILED) return {...previous, failure: report.data.payload}
  return previous.ready ? previous : {...previous, ready: true}
}

function fold(previous: WallState, event: MessageEvent | undefined, frame: HTMLIFrameElement): WallState {
  if (event === undefined) return previous
  if (event.source === frame.contentWindow) return fromFrame(previous, event.data)
  if (event.source !== window) return previous
  const envelope = Envelope.safeParse(event.data)
  if (!envelope.success || envelope.data.event !== OPERATIONS) return previous
  return previous.tree ? previous : {...previous, tree: true}
}

export function createWall(frame: HTMLIFrameElement): Accessor<WallState> {
  makeEventListener(window, 'message', (event) => {
    const envelope = Envelope.safeParse(event.data)
    const target = frame.contentWindow
    if (event.source !== window || target === null || !envelope.success) return
    target.postMessage(envelope.data, location.origin)
  })
  const message = from<MessageEvent>((set) => makeEventListener(window, 'message', (event) => set(event)))
  return createMemo<WallState>((previous) => fold(previous, message(), frame), WAITING)
}
