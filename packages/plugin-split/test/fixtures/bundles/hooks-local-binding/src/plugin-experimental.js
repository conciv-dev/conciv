import {defineBundlerHook, Plugin} from '@conciv/frontend-plugin-api'

export default Plugin.define({
  hooks: defineBundlerHook((ctx) => {
    const name = 'conciv-fixture'

    ctx.inject(() => void window.dispatchEvent(new Event(name)))
  }),
  setup() {},
})
