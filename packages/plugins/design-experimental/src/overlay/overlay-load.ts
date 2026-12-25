import type {Context} from '@conciv/frontend-plugin-api'
import {readLiveRects} from './live-page.js'
import {DesignOverlay, type Scene} from './overlay-rpc.js'
import type {OverlayHeld} from './overlay-state.js'

const NO_SESSION =
  'the widget has no open session to measure the page through, so whether the page still matches this pairing was not read'

const NOTHING_TO_CHECK = 'this route holds no pairing to check the page against'

const UNREADABLE = 'the engine answered something this panel could not read'

export type SceneReader = {
  readonly load: (asked: {readonly revision: string | null}) => Promise<void>
}

const sayFailure = (error: unknown): string => (error instanceof Error ? error.message : UNREADABLE)

const viewportNow = () => ({w: window.innerWidth, h: window.innerHeight})

export const createSceneReader = (input: {readonly ctx: Context; readonly held: OverlayHeld}): SceneReader => {
  const {ctx, held} = input
  const overlay = () => ctx.client.rpc(DesignOverlay)

  const check = async (read: Scene): Promise<void> => {
    if (read.design === null || read.revision === null) {
      held.write({standing: {status: 'read', standing: {stands: 'unpaired', reason: NOTHING_TO_CHECK}}})
      return
    }
    const session = ctx.sessions.current()?.id
    if (session === undefined) {
      held.write({
        standing: {status: 'read', standing: {stands: 'unchecked', revision: read.revision, reason: NO_SESSION}},
      })
      return
    }
    held.write({standing: {status: 'checking'}})
    try {
      const standing = await overlay().standing({
        session,
        route: read.route,
        design: read.design,
        revision: read.revision,
        page: {tab: ctx.browserTab.id, route: read.route},
      })
      if (ctx.signal.aborted) return
      held.write({standing: {status: 'read', standing}})
    } catch (error) {
      if (ctx.signal.aborted) return
      ctx.log.error({
        message: 'the design overlay could not read whether the page still matches',
        action: 'design-overlay',
        error,
      })
      held.write({standing: {status: 'failed', reason: sayFailure(error)}})
    }
  }

  return {
    load: async (asked) => {
      held.write({scene: {status: 'loading'}, standing: {status: 'idle'}})
      try {
        const read = await overlay().scene({
          route: location.pathname,
          revision: asked.revision,
          width: document.documentElement.clientWidth,
        })
        if (ctx.signal.aborted) return
        held.write({scene: {status: 'ready', scene: read}, rects: readLiveRects(document.body), view: viewportNow()})
        await check(read)
      } catch (error) {
        if (ctx.signal.aborted) return
        ctx.log.error({
          message: 'the design overlay could not read what the pairing knows',
          action: 'design-overlay',
          error,
        })
        held.write({scene: {status: 'failed', reason: sayFailure(error)}})
      }
    },
  }
}
