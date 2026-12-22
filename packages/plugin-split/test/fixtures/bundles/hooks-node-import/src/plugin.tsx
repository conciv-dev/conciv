import {readFileSync} from 'node:fs'
import {defineBundlerHook, Plugin, type BundlerHookContext} from '@conciv/backend-plugin-api/effect'

const named = (): string => readFileSync('event.txt', 'utf8')

export default Plugin.define({
  id: 'hooks-node-import',
  hooks: defineBundlerHook((ctx: BundlerHookContext) =>
    ctx.inject(() => void window.dispatchEvent(new Event(named()))),
  ),
})
