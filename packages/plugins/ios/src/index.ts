import {Effect} from 'effect'
import {Simctl} from './simctl.js'
import {register} from './tools.js'
import {Plugin} from '@conciv/backend-plugin-api/effect'

export default Plugin.define({
  id: 'ios',
  effect: (ctx) => register(ctx).pipe(Effect.provide(Simctl.layer)),
})
