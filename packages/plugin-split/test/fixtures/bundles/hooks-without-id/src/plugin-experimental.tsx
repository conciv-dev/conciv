import {defineBundlerHook, Plugin, type BundlerHookContext} from '@conciv/frontend-plugin-api'

export default Plugin.define({
  enforce: 'pre',
  hooks: defineBundlerHook((ctx: BundlerHookContext) =>
    ctx.inject(() => void window.dispatchEvent(new Event('conciv-fixture'))),
  ),
  setup() {},
})
