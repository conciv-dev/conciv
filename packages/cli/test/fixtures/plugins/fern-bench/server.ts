import {z} from 'zod'
import {createError} from 'evlog'
import {Plugin} from '@conciv/backend-plugin-api/effect'

export default Plugin.define({
  id: 'fern-bench',
  effect: (ctx) =>
    ctx.tool.transform((tools) => {
      tools.add({
        name: 'bench_crack',
        description: 'Fail the way the bench itself is broken',
        input: z.object({plant: z.string()}),
        output: z.object({plant: z.string()}),
        execute: () => {
          throw createError({
            code: 'bench.CRACKED',
            status: 500,
            message: 'the bench cracked under the plant',
            why: 'the bench broke its own invariant; no argument of the call can avoid it',
            fix: 'Report this with the message above. Do not retry the call.',
          })
        },
      })
    }),
})
