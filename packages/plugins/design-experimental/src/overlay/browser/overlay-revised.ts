import {createCollection, useLiveQuery, type Collection} from '@tanstack/solid-db'
import type {Context} from '@conciv/frontend-plugin-api'
import {DesignOverlay, type Revised} from '../overlay-rpc.js'

export type RevisedCollection = Collection<Revised, string>

export const revisedByRoute = (ctx: Context): RevisedCollection =>
  createCollection<Revised, string>({
    getKey: (revised) => revised.route,
    sync: {
      rowUpdateMode: 'full',
      sync: (params) => {
        const stop = ctx.client.rpc(DesignOverlay).events.on('revised', (event) => {
          const landed = event.data
          params.begin()
          params.write({type: params.collection.has(landed.route) ? 'update' : 'insert', value: landed})
          params.commit()
        })
        params.markReady()
        return {cleanup: () => stop()}
      },
    },
  })

export const revisionOnThisRoute = (input: {
  readonly revised: RevisedCollection
  readonly route: () => string
}): (() => Revised | null) => {
  const landed = useLiveQuery((q) => q.from({row: input.revised}))
  return () => landed().find((row: Revised) => row.route === input.route()) ?? null
}
