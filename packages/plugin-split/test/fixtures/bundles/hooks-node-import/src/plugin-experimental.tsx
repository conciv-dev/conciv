import {readFileSync} from 'node:fs'
import {defineBundlerHook, Plugin, type BundlerHookContext} from '@conciv/frontend-plugin-api'

const named = (): string => readFileSync('event.txt', 'utf8')

export default Plugin.define({
  hooks: defineBundlerHook((ctx: BundlerHookContext) =>
    ctx.inject(() => void window.dispatchEvent(new Event(named()))),
  ),
  setup() {},
})
