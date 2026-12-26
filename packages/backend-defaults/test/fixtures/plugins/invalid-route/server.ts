import {Plugin, type Rpc} from '@conciv/backend-plugin-api'
import {z} from 'zod'

export default Plugin.define({
  id: 'invalid-route',
  async setup(ctx) {
    const invalidRoute = z.object({method: z.string(), path: z.string()}).parse(ctx.options) as Rpc.Route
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
        id: 'original',
        methods: {
          preview: {route: invalidRoute, input: z.object({key: z.string()}), output: z.string()},
        },
        events: {},
      },
      {preview: async ({key}) => key},
    )
  },
})
