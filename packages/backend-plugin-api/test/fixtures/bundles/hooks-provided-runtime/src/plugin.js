import {createRoot} from 'solid-js'
import {defineBundlerHook, Plugin} from '@conciv/backend-plugin-api/effect'

const named = () => createRoot(() => 'conciv-fixture')

export default Plugin.define({
  id: 'hooks-provided-runtime',
  hooks: defineBundlerHook((ctx) => ctx.inject(() => void window.dispatchEvent(new Event(named())))),
})
