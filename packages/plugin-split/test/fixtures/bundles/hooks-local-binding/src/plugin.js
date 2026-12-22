import {defineBundlerHook, Plugin} from '@conciv/backend-plugin-api/effect'

export default Plugin.define({
  id: 'hooks-local-binding',
  hooks: defineBundlerHook((ctx) => {
    const name = 'conciv-fixture'

    ctx.inject(() => void window.dispatchEvent(new Event(name)))
  }),
})
