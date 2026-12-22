import {defineBundlerHook, Plugin} from '@conciv/backend-plugin-api/effect'

const id = 'hooks-unread-id'

export default Plugin.define({
  id,
  hooks: defineBundlerHook((ctx) => ctx.inject(() => void window.dispatchEvent(new Event('conciv-fixture')))),
})
