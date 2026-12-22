import {defineBundlerHook, Plugin} from '@conciv/backend-plugin-api/effect'

export default Plugin.define({
  id: 'hooks-wrong-key',
  bundler: defineBundlerHook((ctx) => ctx.inject(() => void window.dispatchEvent(new Event('conciv-fixture')))),
})
