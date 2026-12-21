import {createFileRoute, linkOptions, redirect, stripSearchParams} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {Show, type JSX} from 'solid-js'
import {LoginDialog} from '../app/login-dialog.js'
import {loggedIn, useLogin} from '../app/login-provider.js'
import {loginSearchSchema} from '../lib/login-search-schemas.js'

export const Route = createFileRoute('/login')({
  validateSearch: loginSearchSchema,
  staticData: {shell: 'login'},
  search: {middlewares: [stripSearchParams(['open'])]},
  beforeLoad: async ({context, search}) => {
    if (search.open === true)
      throw redirect({state: SYSTEM_MOVE, replace: true, to: '/login', search: {...search, open: undefined}})
    if (await loggedIn(context)) throw redirect({state: SYSTEM_MOVE, href: search.redirect ?? '/panel?open=true'})
  },
  component: LoginRoute,
})

function LoginRoute(): JSX.Element {
  const login = useLogin()
  return (
    <Show when={login}>
      {(current) => <LoginDialog login={current()} close={linkOptions({to: '/', search: {open: undefined}})} />}
    </Show>
  )
}
