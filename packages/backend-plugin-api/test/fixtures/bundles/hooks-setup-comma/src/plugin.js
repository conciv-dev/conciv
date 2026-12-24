import {defineBundlerHook, Plugin} from '@conciv/backend-plugin-api/effect'

export default Plugin.define({
  id: 'setup-comma',
  enforce: 'pre',
  hooks: defineBundlerHook((ctx) => ctx.inject(() => void window.dispatchEvent(new Event('setup-comma')))),
  async setup() {},
  effect: () => undefined,
})
