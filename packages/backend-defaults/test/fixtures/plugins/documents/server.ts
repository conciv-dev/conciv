import {Plugin} from '@conciv/backend-plugin-api'
import {z} from 'zod'

export default Plugin.define({
  id: 'documents',
  async setup(ctx) {
    await ctx.rpc.register(
      {
        id: 'files',
        methods: {
          read: {route: {method: 'GET', path: '/assets/{id}'}, input: z.object({id: z.string()}), output: z.file()},
        },
        events: {},
      },
      {
        read: async ({id}) => new File([id], 'document.txt', {type: 'text/plain'}),
      },
    )
  },
})
