import {Log} from '@conciv/backend-plugin-api/effect'
import {Viewport} from '@conciv/plugin-viewport/rpc'
import {Effect, Layer} from 'effect'
import {findTab, type Pages} from '../measure/browser-measurer.js'
import {unreadable} from '../measure/reading.js'
import {PageWidths, type PageWidth} from '../services/page-widths.js'

const NO_VIEWPORT =
  'no viewport plugin answers in this project, so the page cannot be put at the width the design states and the two sides were kept apart instead'

const sized = (state: {readonly size: PageWidth}): PageWidth => state.size

export const pageWidthsLayer = (ctx: Pages): Layer.Layer<PageWidths> =>
  Layer.succeed(PageWidths)({
    read: (input) =>
      Effect.gen(function* readIt() {
        const tab = yield* findTab({browserTabs: ctx.browserTabs}, input.page)
        const state = yield* ctx
          .rpc(Viewport)
          .get({sessionId: input.session, tabId: tab.id})
          .pipe(Effect.mapError(() => unreadable(input.page, NO_VIEWPORT)))
        return sized(state)
      }),
    put: (input) =>
      Effect.gen(function* putIt() {
        const tab = yield* findTab({browserTabs: ctx.browserTabs}, input.page)
        const state = yield* ctx
          .rpc(Viewport)
          .set({sessionId: input.session, tabId: tab.id, size: input.size})
          .pipe(Effect.mapError(() => unreadable(input.page, NO_VIEWPORT)))
        yield* Log.debug('design put the page at a width of its own before picturing it', {
          route: input.page.route,
          width: input.size?.width ?? null,
          height: input.size?.height ?? null,
        })
        return sized(state)
      }),
  })
