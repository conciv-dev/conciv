import {type JSX, Show} from 'solid-js'
import {LoginDialog} from '../app/login-dialog.js'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {loggedIn, useLogin} from '../app/login-provider.js'
import {createFileRoute, linkOptions, redirect} from '@tanstack/solid-router'

export const Route = createFileRoute('/panel/_authed/$sessionId/$view/login')({
  beforeLoad: async ({context, params}) => {
    if (await loggedIn(context)) throw redirect({state: SYSTEM_MOVE, to: '/panel/$sessionId/$view', params})
  },
  component: ViewLoginRoute,
})

function ViewLoginRoute(): JSX.Element {
  const login = useLogin()
  const params = Route.useParams()
  return (
    <Show when={login}>
      {(current) => (
        <LoginDialog login={current()} close={linkOptions({to: '/panel/$sessionId/$view', params: params()})} />
      )}
    </Show>
  )
}
