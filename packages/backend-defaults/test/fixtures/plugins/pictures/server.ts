import {Plugin, Rpc} from '@conciv/backend-plugin-api'
import {z} from 'zod'

export const Pictures = Rpc.define({
  id: 'gallery',
  methods: {
    calls: {input: z.object({}), output: z.number()},
    stream: {
      route: {method: 'GET', path: '/stream/{id}'},
      input: z.strictObject({id: z.string()}),
      output: z.instanceof(ReadableStream),
    },
    read: {
      route: {method: 'GET', path: '/files/{id}'},
      input: z.strictObject({id: z.string()}),
      output: z.file(),
      errors: {NOT_FOUND: z.undefined()},
    },
  },
  events: {},
})

export const image = '<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>'

export default Plugin.define({
  id: 'pictures',
  async setup(ctx) {
    let calls = 0
    const finish = Promise.withResolvers<void>()
    const registration = await ctx.rpc.register(Pictures, {
      stream: async ({id}) =>
        new ReadableStream({
          async start(controller) {
            controller.enqueue(new TextEncoder().encode(id))
            await finish.promise
            controller.enqueue(new TextEncoder().encode(' finished'))
            controller.close()
          },
        }),
      calls: async () => calls,
      read: async ({id}, context) => {
        calls++
        if (id === 'pending') await finish.promise
        else if (id !== 'small circle') return context.error('NOT_FOUND', 'No picture')
        return new File([image], 'circle.svg', {type: 'image/svg+xml'})
      },
    })
    return async () => {
      await registration.dispose()
      finish.resolve()
    }
  },
})
