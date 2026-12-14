import {untrack} from 'solid-js'
import {consumeMagicLinkCode} from '@conciv/client/magic-link'
import {createEngineLogin, type EngineLogin} from './engine-login.js'
import {useEngine} from './engine-provider.js'
import {usePlatform} from './platform.js'
import {createSimpleContext} from './simple-context.js'

function engineLogin(): {readonly login: EngineLogin | undefined} {
  const {engine} = useEngine()
  const firstEngine = untrack(engine)
  if (firstEngine === undefined) return {login: undefined}
  const connection = () => (engine() ?? firstEngine).connection
  return {login: createEngineLogin(connection, usePlatform().loginCode ?? consumeMagicLinkCode())}
}

export const {use: useLogin, provider: LoginProvider} = createSimpleContext({
  name: 'Login',
  gate: false,
  init: engineLogin,
})
