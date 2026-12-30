import {z} from 'zod'
import {Plugin, Rpc} from '@conciv/backend-plugin-api'

export const Pictures = Rpc.define({
  id: 'gallery',
  methods: {
    count: {input: z.object({}), output: z.number()},
    read: {
      route: {method: 'GET', path: '/assets/{id}'},
      input: z.strictObject({id: z.string(), variant: z.string().optional()}),
      output: z.file(),
      errors: {NOT_FOUND: z.undefined()},
    },
    stream: {
      route: {method: 'GET', path: '/stream'},
      input: z.strictObject({}),
      output: z.instanceof(ReadableStream),
    },
  },
  events: {},
})

export const pixel = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1"/></svg>'

export default Plugin.define({
  id: 'pictures',
  async setup(ctx) {
    let reads = 0
    const stopped = Promise.withResolvers<void>()
    await ctx.rpc.register(Pictures, {
      count: async () => reads,
      read: async ({id, variant}, context) => {
        reads++
        if (id !== 'a b' || variant !== 'small') return context.error('NOT_FOUND', 'No such picture')
        return new File([pixel], 'pixel.svg', {type: 'image/svg+xml'})
      },
      stream: async () =>
        new ReadableStream({
          async start(controller) {
            const encoder = new TextEncoder()
            controller.enqueue(encoder.encode('before'))
            await stopped.promise
            controller.enqueue(encoder.encode('after'))
            controller.close()
          },
        }),
    })
    return () => stopped.resolve()
  },
})
