import {defineBundlerHook, Plugin} from '@conciv/backend-plugin-api/effect'

export default Plugin.define({
  id: 'hooks-two-engines-other',
  hooks: defineBundlerHook((ctx) => ctx.inject(() => void window.dispatchEvent(new Event('other-engine')))),
})
