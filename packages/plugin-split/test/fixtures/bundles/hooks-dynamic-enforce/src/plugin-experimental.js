import {defineBundlerHook, Plugin} from '@conciv/frontend-plugin-api'

const order = 'pre'

export default Plugin.define({
  enforce: order,
  hooks: defineBundlerHook((ctx) => ctx.inject(() => void window.dispatchEvent(new Event('conciv-fixture')))),
  setup() {},
})
