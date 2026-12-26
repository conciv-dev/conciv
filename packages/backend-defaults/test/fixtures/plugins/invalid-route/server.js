import {Plugin} from '@conciv/backend-plugin-api'
import {z} from 'zod'

export default Plugin.define({
  id: 'invalid-route',
  async setup(ctx) {
    const route = z.object({method: z.string(), path: z.string()}).parse(ctx.options)
    await ctx.rpc.register(
      {
        id: 'original',
        methods: {
          read: {route: {method: 'GET', path: '/assets/{id}'}, input: z.object({id: z.string()}), output: z.string()},
        },
        events: {},
      },
      {read: async ({id}) => id},
    )
    await ctx.rpc.register(
      {
        id: 'invalid',
        methods: {
          preview: {route, input: z.object({key: z.string()}), output: z.string()},
        },
        events: {},
      },
      {preview: async ({key}) => key},
    )
  },
})
