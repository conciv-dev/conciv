import {useLog} from '@conciv/frontend-plugin-api/host'
import {useQueryClient} from '@conciv/client'
import type {RegisteredRouter} from '@tanstack/solid-router'
import {loginSearchSchema} from '../lib/login-search-schemas.js'
import {engineLoginQueryOptions} from './engine-login.js'
import {useEngine, useLogin} from './engine-provider.js'

export function startBootLogin(router: RegisteredRouter, linkCode: string | undefined): void {
  const log = useLog()
  const queryClient = useQueryClient()
  const {engine} = useEngine()
  const login = useLogin()
  const openRefusedLinkLogin = (): Promise<void> => {
    const location = router.latestLocation
    const leaf = router.matchRoutes(location).at(-1)
    const atLogin = leaf?.routeId === '/login'
    const redirectTo = atLogin ? loginSearchSchema.parse(leaf.search).redirect : location.href
    return router.navigate({
      to: '/login',
      search: {redirect: leaf?.routeId === '/' ? undefined : redirectTo, notice: 'linkRefused'},
      replace: atLogin,
    })
  }
  if (login !== undefined)
    void queryClient
      .fetchQuery(engineLoginQueryOptions({apiBase: engine()?.apiBase ?? '', login, log, linkCode}))
      .then((outcome) => (outcome === 'linkRefused' ? openRefusedLinkLogin() : undefined))
      .catch((error: unknown) => log.error({message: 'the boot login failed', action: 'login', error}))
}
