import {defineBundlerHook, Plugin} from '@conciv/backend-plugin-api/effect'

const makeHook = () => {
  throw new Error('the host page is not ready')
}

export default Plugin.define({
  id: 'hooks-made-function',
  hooks: defineBundlerHook((ctx) => ctx.inject(makeHook())),
})
