import {type JSX, Show} from 'solid-js'
import {LoginDialog} from '../app/login-dialog.js'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {loggedIn, useLogin} from '../app/login-provider.js'
import {loginSearchSchema} from '../lib/login-search-schemas.js'
import {createFileRoute, linkOptions, redirect, stripSearchParams} from '@tanstack/solid-router'

export const Route = createFileRoute('/login')({
  validateSearch: loginSearchSchema,
  staticData: {shell: 'login'},
  search: {middlewares: [stripSearchParams({open: false})]},
  beforeLoad: async ({context, search}) => {
    if (search.open) throw redirect({state: SYSTEM_MOVE, replace: true, to: '/login', search: {...search, open: false}})
    if (await loggedIn(context)) throw redirect({state: SYSTEM_MOVE, href: search.redirect ?? '/panel?open=true'})
  },
  component: LoginRoute,
})

function LoginRoute(): JSX.Element {
  const login = useLogin()
  return (
    <Show when={login}>
      {(current) => <LoginDialog login={current()} close={linkOptions({to: '/', search: {open: false}})} />}
    </Show>
  )
}
