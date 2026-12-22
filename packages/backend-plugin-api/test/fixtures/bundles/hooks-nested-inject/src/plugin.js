import {defineBundlerHook, Plugin} from '@conciv/backend-plugin-api/effect'

export default Plugin.define({
  id: 'hooks-nested-inject',
  hooks: defineBundlerHook((ctx) =>
    ctx.inject(() => void ctx.inject(() => void window.dispatchEvent(new Event('conciv-fixture')))),
  ),
})
