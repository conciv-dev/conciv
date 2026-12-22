import {defineBundlerHook, Plugin} from '@conciv/backend-plugin-api/effect'

const fallback = 'fallback-event'

const {named = fallback} = {}

const key = 'computed-event'

const {[key]: picked = 'nothing'} = {}

const label = 'loop-event'

const afterLoop = (list) => {
  for (const label of list) void label

  return label
}

const paramFallback = 'param-default-event'

const fromParam = (name = paramFallback) => {
  const paramFallback = 'nothing'

  return name === 'nothing' ? paramFallback : name
}

function install() {
  return 'install-ran'
}

export {install}

export default Plugin.define({
  id: 'hooks-module-scope',
  enforce: 'pre',
  hooks: defineBundlerHook((ctx) =>
    ctx.inject(
      () => void window.dispatchEvent(new Event([named, picked, afterLoop([]), fromParam(), install()].join(':'))),
    ),
  ),
})
