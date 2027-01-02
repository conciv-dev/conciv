import {z} from 'zod'
import {Effect} from 'effect'
import {Log} from '@internal/log/effect'
import {Plugin, unit} from '@conciv/backend-plugin-api/effect'

export default Plugin.define({
  id: 'greeter-effect',
  effect: (ctx) =>
    Log.info('greeter-effect is ready').pipe(
      unit('ready'),
      Effect.andThen(
        ctx.tool.transform((tools) => {
          tools.add({
            name: 'greet_effect',
            description: 'Greet someone from the Effect entry',
            input: z.object({name: z.string()}),
            output: z.object({greeting: z.string()}),
            execute: ({name}) =>
              Log.debug('greeter-effect is about to greet', {name}).pipe(
                Effect.andThen(Log.warn('greeter-effect greeted', {name})),
                Effect.as({output: {greeting: `Hello ${name}, from the Effect entry`}}),
              ),
          })
        }),
      ),
    ),
})
