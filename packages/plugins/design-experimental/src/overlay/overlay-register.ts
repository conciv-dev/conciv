import {readScene} from './overlay-store.js'
import {ImageStore} from '../services/images.js'
import {Measurer} from '../services/measurer.js'
import type {Targets} from '../tools/targets.js'
import {readPicture} from './overlay-picture.js'
import {SessionId} from '@conciv/types/chat-types'
import {readStanding} from './overlay-standing.js'
import type {DesignError} from '../errors/errors.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import type {Announced} from './overlay-announced.js'
import type {SettleServices} from '../pairing/settle.js'
import {DesignSource} from '../services/design-source.js'
import {MappingStore} from '../services/mapping-store.js'
import {Context, Effect, type Scope, Stream} from 'effect'
import {DesignOverlay, type Revised} from './overlay-rpc.js'
import type {Context as PluginContext} from '@conciv/backend-plugin-api/effect/plugin'

const UNNAMED_CODE = 'STORE'

const NO_FIX = 'read the design panel for what it could not read, then call design_get again'

const NOT_A_SESSION = 'the overlay named a session the engine cannot read as a session id'

const said = (error: DesignError): {readonly code: string; readonly fix: string} => ({
  code: error.code ?? UNNAMED_CODE,
  fix: error.fix ?? NO_FIX,
})

const undelivered = (revised: Revised, cause: unknown): Effect.Effect<void> =>
  Log.warn('design wrote a revision and could not tell the overlays open on that route about it', {
    action: 'design-overlay',
    ...revised,
    cause,
  })

export const registerOverlay = (input: {
  readonly ctx: Pick<PluginContext, 'rpc'>
  readonly services: Context.Context<SettleServices | ImageStore>
  readonly targets: Targets
  readonly announced: Announced
}): Effect.Effect<unknown, unknown, Scope.Scope> => {
  const store = Context.get(input.services, MappingStore)
  const source = Context.get(input.services, DesignSource)
  const measurer = Context.get(input.services, Measurer)
  const images = Context.get(input.services, ImageStore)
  const registered = input.ctx.rpc.register(DesignOverlay, {
    scene: (asked, call) =>
      readScene({
        store,
        source,
        targets: input.targets,
        route: asked.route,
        design: asked.design ?? null,
        revision: asked.revision ?? null,
        width: asked.width,
      }).pipe(
        Effect.mapError((error) => call.error('DESIGN_FAILED', error.message, said(error))),
        Effect.withSpan('design.overlay.scene'),
      ),
    picture: (asked, call) =>
      readPicture({
        store,
        images,
        route: asked.route,
        design: asked.design,
        revision: asked.revision,
        node: asked.node,
      }).pipe(Effect.mapError((error) => call.error('DESIGN_FAILED', error.message, said(error)))),
    standing: (asked, call) => {
      const named = SessionId.safeParse(asked.session)
      if (!named.success) return Effect.fail(call.error('SESSION_REFUSED', NOT_A_SESSION, {session: asked.session}))
      return readStanding({
        store,
        source,
        measurer,
        session: named.data,
        route: asked.route,
        design: asked.design,
        revision: asked.revision,
        page: asked.page,
      }).pipe(
        Effect.mapError((error) => call.error('DESIGN_FAILED', error.message, said(error))),
        Effect.withSpan('design.overlay.standing'),
      )
    },
  })
  return Effect.tap(registered, (registration) =>
    Stream.fromQueue(input.announced).pipe(
      Stream.runForEach((revised) =>
        registration.events.emit('revised', revised).pipe(
          Effect.catch((cause) => undelivered(revised, cause)),
          Effect.catchDefect((cause) => undelivered(revised, cause)),
        ),
      ),
      Effect.forkScoped({startImmediately: true}),
    ),
  )
}
