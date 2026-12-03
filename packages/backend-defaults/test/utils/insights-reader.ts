import {z} from 'zod'
import {Plugin} from '@conciv/backend-plugin-api'
import {fromPromise} from '@conciv/backend-plugin-api/promise/adapter'

export const insightsReader = fromPromise(
  Plugin.define({
    id: 'insights-reader',
    async setup(ctx) {
      await ctx.rpc.register(
        {
          id: 'insights-reader',
          methods: {
            errors: {input: z.object({}), output: z.unknown()},
            runs: {input: z.object({}), output: z.unknown()},
          },
          events: {},
        },
        {
          errors: () => ctx.logs.query({level: ['error'], source: 'client', limit: 5}),
          runs: () => ctx.session.runs.list({}),
        },
      )
    },
  }),
)
