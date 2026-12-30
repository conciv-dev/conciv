import {z} from 'zod'
import {Buffer} from 'node:buffer'
import type {EvlogError} from 'evlog'
import {Effect, Layer, Option} from 'effect'
import {readPngSize} from '../model/shot.js'
import {unreadable} from '../measure/reading.js'
import {PageShots} from '../services/page-shots.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import type {CallerSession} from '../services/session.js'
import {SHOT_OPERATION, ShotReplySchema} from '../page/shot.js'
import {Definition as PageDefinition} from '@conciv/protocol/page'
import {findTab, type Pages} from '../measure/browser-measurer.js'
import type {BrowserTab} from '@conciv/protocol/schema/browser-tab'

const UNANSWERED = 'the page did not send the region inside the time this call had left to capture it'

const NOT_A_PNG = 'the page sent something that is not a PNG'

type TabId = BrowserTab['id']

type PageHost = {
  readonly byId: (tabId: TabId) => Effect.Effect<BrowserTab, EvlogError>
  readonly operate: (input: {
    readonly sessionId: CallerSession
    readonly tabId: TabId
    readonly name: string
    readonly input: {readonly key: string; readonly scale: number | null}
    readonly reading: boolean
  }) => Effect.Effect<unknown, {readonly message: string}>
}

const pageShots = (designSource: PageHost): PageShots => ({
  read: (input) =>
    Effect.gen(function* () {
      const tab = yield* findTab({browserTabs: {byId: designSource.byId}}, input.page)
      const answered = yield* designSource
        .operate({
          sessionId: input.session,
          tabId: tab.id,
          name: SHOT_OPERATION,
          input: {key: input.key, scale: input.scale},
          reading: true,
        })
        .pipe(
          Effect.mapError((error) => unreadable(input.page, error.message)),
          Effect.timeoutOption(input.deadline.ms),
        )
      if (Option.isNone(answered)) return yield* Effect.fail(unreadable(input.page, UNANSWERED))
      const reply = ShotReplySchema.safeParse(answered.value)
      if (!reply.success) return yield* Effect.fail(unreadable(input.page, z.prettifyError(reply.error)))
      const bytes = new Uint8Array(Buffer.from(reply.data.image, 'base64'))
      const size = readPngSize(bytes)
      if (size === null) return yield* Effect.fail(unreadable(input.page, NOT_A_PNG))
      yield* Log.debug('design captured a region of the page as it is rendered', {
        route: input.page.route,
        key: input.key,
        scale: reply.data.scale,
        devicePixelRatio: reply.data.devicePixelRatio,
        bytes: bytes.length,
        width: size.width,
        height: size.height,
      })
      return {
        producer: {kind: 'page', implementation: 'snapdom'},
        bytes,
        width: size.width,
        height: size.height,
        scale: reply.data.scale,
        devicePixelRatio: reply.data.devicePixelRatio,
      }
    }),
})

export const pageShotsLayer = (ctx: Pages): Layer.Layer<PageShots> =>
  Layer.succeed(PageShots)(
    pageShots({
      byId: ctx.browserTabs.byId,
      operate: (input) => ctx.rpc(PageDefinition).operate(input),
    }),
  )
