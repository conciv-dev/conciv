import {readFileSync} from 'node:fs'
import {defineBundlerHook, Plugin} from '@conciv/backend-plugin-api/effect'

const named = () => readFileSync('event.txt', 'utf8')

export default Plugin.define({
  id: 'hooks-node-import',
  hooks: defineBundlerHook((ctx) => ctx.inject(() => void window.dispatchEvent(new Event(named())))),
})
