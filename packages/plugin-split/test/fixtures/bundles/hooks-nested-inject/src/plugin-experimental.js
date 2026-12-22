import {defineBundlerHook, Plugin} from '@conciv/frontend-plugin-api'

export default Plugin.define({
  hooks: defineBundlerHook((ctx) =>
    ctx.inject(() => void ctx.inject(() => void window.dispatchEvent(new Event('conciv-fixture')))),
  ),
  setup() {},
})
