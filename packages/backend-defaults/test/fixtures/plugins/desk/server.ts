import {Effect} from 'effect'
import {z} from 'zod'
import * as Rpc from '@conciv/protocol/schema/rpc'
import {Plugin} from '@conciv/backend-plugin-api/effect'

const Desk = Rpc.define({
  id: 'desk',
  methods: {note: {input: z.object({text: z.string()}), output: z.object({ok: z.boolean()})}},
  events: {},
})

export default Plugin.define({
  id: 'desk',
  effect: (ctx) =>
    Effect.gen(function* () {
      yield* ctx.tool.transform((tools) => {
        tools.add({
          name: 'desk_echo',
          description: 'Say the text back',
          input: z.object({text: z.string()}),
          output: z.object({text: z.string()}),
          execute: ({text}) => Effect.succeed({output: {text}}),
        })
      })
      yield* ctx.rpc
        .register(Desk, {note: ({text}) => Effect.as(Effect.logInfo(`desk noted ${text}`), {ok: true})})
        .pipe(Effect.orDie)
    }),
})
