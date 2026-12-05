import {createFileRoute, linkOptions, redirect} from '@tanstack/solid-router'
import {Show, type JSX} from 'solid-js'
import {EngineLoginDialog, loggedIn} from '../app/engine-login.js'
import {loginSearchSchema} from '../lib/login-search-schemas.js'

export const Route = createFileRoute('/login')({
  validateSearch: loginSearchSchema,
  beforeLoad: async ({context, search}) => {
    if (await loggedIn(context)) throw redirect({href: search.redirect ?? '/panel/latest?open=true', replace: true})
  },
  component: LoginRoute,
})

function LoginRoute(): JSX.Element {
  const login = Route.useRouteContext({select: (context) => context.login})
  const notice = Route.useSearch({select: (search) => search.notice})
  return (
    <Show when={login()}>
      {(current) => (
        <EngineLoginDialog
          trust={current().trust()}
          notice={notice()}
          close={linkOptions({to: '/', search: {open: undefined}, replace: true})}
        />
      )}
    </Show>
  )
}
