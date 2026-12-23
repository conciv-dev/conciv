import {defineBundlerHook, Plugin} from '@conciv/backend-plugin-api/effect'
import {mentioned} from './mentions.js'

export const describes = mentioned

export default Plugin.define({
  id: 'hooks-mentioned-elsewhere',
  hooks: defineBundlerHook((ctx) => ctx.inject(() => void window.dispatchEvent(new Event('mentioned-elsewhere')))),
})
