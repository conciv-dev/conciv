import {defineBundlerHook, Plugin} from '@conciv/frontend-plugin-api'

const makeHook = () => {
  throw new Error('the host page is not ready')
}

export default Plugin.define({
  hooks: defineBundlerHook((ctx) => ctx.inject(makeHook())),
  setup() {},
})
