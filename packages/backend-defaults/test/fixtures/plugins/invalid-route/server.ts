import {Plugin} from '@conciv/backend-plugin-api'
import {z} from 'zod'

export default Plugin.define({
  id: 'invalid-route',
  async setup(ctx) {
    await ctx.rpc.register(
      {
        id: 'invalid',
        methods: {
          read: {
            route: {method: 'GET', path: ctx.options.typo ? '/files/{typo}' : '/files/{id}.png'},
            input: z.object({id: z.string()}),
            output: z.string(),
          },
        },
        events: {},
      },
      {read: async ({id}) => id},
    )
  },
})
