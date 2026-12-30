import type {Context} from '@conciv/frontend-plugin-api'
import {DesignOverlay, type Scene} from '../overlay-rpc.js'
import {type LiveRects, readLiveRects} from './live-page.js'

export type SceneHeld =
  | {readonly status: 'idle'}
  | {readonly status: 'loading'}
  | {readonly status: 'ready'; readonly scene: Scene}
  | {readonly status: 'failed'; readonly reason: string}

export type SceneRead = {readonly scene: SceneHeld; readonly rects?: LiveRects}

const UNREADABLE = 'the engine answered something these boxes could not read'

const sayFailure = (error: unknown): string => (error instanceof Error ? error.message : UNREADABLE)

export const readBoxesScene = async (input: {
  readonly ctx: Context
  readonly route: string
  readonly wrote: (read: SceneRead) => void
}): Promise<void> => {
  const {ctx} = input
  input.wrote({scene: {status: 'loading'}})
  try {
    const read = await ctx.client.rpc(DesignOverlay).scene({
      route: input.route,
      width: document.documentElement.clientWidth,
    })
    if (ctx.signal.aborted) return
    input.wrote({scene: {status: 'ready', scene: read}, rects: readLiveRects(document.body)})
  } catch (error) {
    if (ctx.signal.aborted) return
    ctx.log.error({
      message: 'the design boxes could not read what the pairing knows about this route',
      action: 'design-boxes',
      error,
    })
    input.wrote({scene: {status: 'failed', reason: sayFailure(error)}})
  }
}
