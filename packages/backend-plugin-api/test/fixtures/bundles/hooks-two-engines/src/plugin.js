import {defineBundlerHook, Plugin} from '@conciv/backend-plugin-api/effect'
import other from './other.js'

export const second = other

export default Plugin.define({
  id: 'hooks-two-engines',
  hooks: defineBundlerHook((ctx) => ctx.inject(() => void window.dispatchEvent(new Event('one-engine')))),
})
