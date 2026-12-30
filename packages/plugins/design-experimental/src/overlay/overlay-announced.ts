import {Clock, Effect, Queue} from 'effect'
import type {Revised} from './overlay-rpc.js'
import type {MappingStore} from '../services/mapping-store.js'

export type Announced = Queue.Queue<Revised>

const said = (input: {
  readonly announced: Announced
  readonly route: string
  readonly design: Revised['design']
  readonly revision: string
  readonly wrote: Revised['wrote']
}): Effect.Effect<void> =>
  Effect.flatMap(Clock.currentTimeMillis, (at) =>
    Queue.offer(input.announced, {
      route: input.route,
      design: input.design,
      revision: input.revision,
      wrote: input.wrote,
      at,
    }).pipe(Effect.asVoid),
  )

export const announcingStore = (input: {
  readonly store: MappingStore
  readonly announced: Announced
}): MappingStore => ({
  ...input.store,
  write: (asked) =>
    Effect.tap(input.store.write(asked), (revision) =>
      said({announced: input.announced, route: asked.route, design: asked.design, revision, wrote: 'pairing'}),
    ),
  scored: (asked) =>
    Effect.tap(input.store.scored(asked), () =>
      said({
        announced: input.announced,
        route: asked.route,
        design: asked.design,
        revision: asked.revision,
        wrote: 'check',
      }),
    ),
})
