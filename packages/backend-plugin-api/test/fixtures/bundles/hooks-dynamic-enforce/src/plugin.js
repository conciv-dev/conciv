import {defineBundlerHook, Plugin} from '@conciv/backend-plugin-api/effect'

const order = 'pre'

export default Plugin.define({
  id: 'hooks-dynamic-enforce',
  enforce: order,
  hooks: defineBundlerHook((ctx) => ctx.inject(() => void window.dispatchEvent(new Event('conciv-fixture')))),
})
