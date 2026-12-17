import {Effect} from 'effect'
import {Plugin} from '@conciv/backend-plugin-api/effect'

export default Plugin.define({
  id: 'viewport',
  effect: () => Effect.void,
})
