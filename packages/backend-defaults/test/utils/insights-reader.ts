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
            errors: {input: z.object({where: z.string()}), output: z.unknown()},
            runs: {input: z.object({}), output: z.unknown()},
          },
          events: {},
        },
        {
          errors: ({where}) =>
            ctx.logs
              .query({where, limit: 5})
              .catch((error: unknown) => ({refused: error instanceof Error ? error.message : String(error)})),
          runs: () => ctx.session.runs.list({}),
        },
      )
    },
  }),
)
