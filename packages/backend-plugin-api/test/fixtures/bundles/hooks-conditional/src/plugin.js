import {defineBundlerHook, Plugin} from '@conciv/backend-plugin-api/effect'

const enabled = window.location.search.includes('conciv')

const install = () => void window.dispatchEvent(new Event('conciv-fixture'))

export default Plugin.define({
  id: 'hooks-conditional',
  hooks: defineBundlerHook((ctx) => {
    if (enabled) ctx.inject(() => void install())
  }),
})
