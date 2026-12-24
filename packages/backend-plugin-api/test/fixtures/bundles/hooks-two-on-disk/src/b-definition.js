import {defineBundlerHook, Plugin} from '@conciv/backend-plugin-api/effect'

export default Plugin.define({
  id: 'two-on-disk',
  hooks: defineBundlerHook((ctx) => ctx.inject(() => void window.dispatchEvent(new Event('b-definition')))),
  effect: () => undefined,
})
