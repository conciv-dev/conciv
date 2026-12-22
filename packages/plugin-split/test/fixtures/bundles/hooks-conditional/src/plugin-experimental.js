import {defineBundlerHook, Plugin} from '@conciv/frontend-plugin-api'

const enabled = window.location.search.includes('conciv')

const install = () => void window.dispatchEvent(new Event('conciv-fixture'))

export default Plugin.define({
  hooks: defineBundlerHook((ctx) => {
    if (enabled) ctx.inject(() => void install())
  }),
  setup() {},
})
