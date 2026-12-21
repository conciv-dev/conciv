import {defineBundlerHook, Plugin} from '@conciv/frontend-plugin-api'

export default Plugin.define({
  bundler: defineBundlerHook((ctx) => ctx.inject(() => void window.dispatchEvent(new Event('conciv-fixture')))),
  setup() {},
})
