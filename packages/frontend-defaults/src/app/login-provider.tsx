import {useLog} from '@conciv/frontend-plugin-api/host'
import {consumeMagicLinkCode} from '@conciv/client/magic-link'
import {untrack} from 'solid-js'
import {useQueryClient} from '@conciv/client'
import {createEngineLogin, engineConnected, type EngineLogin} from './engine-login.js'
import {useEngine} from './engine-provider.js'
import {usePlatform} from './platform.js'
import {createSimpleContext} from './simple-context.js'

const loginContext = createSimpleContext({
  name: 'Login',
  init: (): {login: EngineLogin | undefined} => {
    const {engine, trust, utils} = useEngine()
    const firstEngine = untrack(engine)
    if (firstEngine === undefined) return {login: undefined}
    const linkCode = usePlatform().loginCode ?? consumeMagicLinkCode()
    const input = {utils, trust: () => trust() ?? firstEngine.connection.trust, log: useLog(), linkCode}
    return {login: createEngineLogin(input, useQueryClient())}
  },
})

export const LoginProvider = loginContext.provider

export function useLogin(): EngineLogin | undefined {
  return loginContext.use().login
}

export function useConnected(): () => boolean {
  const {engine} = useEngine()
  const login = useLogin()
  return () => (login === undefined ? engine() !== undefined : engineConnected(login.status()))
}
