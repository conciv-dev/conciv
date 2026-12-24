import {defineBundlerHook, Plugin} from '@conciv/backend-plugin-api'

const stamp = '__concivPageStamp'

export default Plugin.define({
  id: 'page-stamp',
  hooks: defineBundlerHook((ctx) => ctx.inject(() => void Reflect.set(window, stamp, 'hooked'))),
  async setup() {},
})
