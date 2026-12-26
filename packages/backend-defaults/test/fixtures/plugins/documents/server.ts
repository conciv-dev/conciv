import {Plugin, Rpc} from '@conciv/backend-plugin-api'
import {z} from 'zod'

export const Documents = Rpc.define({
  id: 'documents',
  methods: {
    read: {
      route: {method: 'GET', path: '/files/{id}'},
      input: z.object({id: z.string()}),
      output: z.file(),
    },
  },
  events: {},
})

export default Plugin.define({
  id: 'documents',
  async setup(ctx) {
    await ctx.rpc.register(Documents, {
      read: async ({id}) => new File([id], 'note.txt', {type: 'text/plain'}),
    })
  },
})
