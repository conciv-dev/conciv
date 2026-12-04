import {createFileRoute, redirect} from '@tanstack/solid-router'
import {Show, type JSX} from 'solid-js'
import {EngineLoginDialog, loggedIn} from '../app/engine-login.js'

export const Route = createFileRoute('/panel/_authed/$sessionId/$view/login')({
  beforeLoad: async ({context, params}) => {
    if (await loggedIn(context)) throw redirect({to: '/panel/$sessionId/$view', params, replace: true})
  },
  component: ViewLoginRoute,
})

function ViewLoginRoute(): JSX.Element {
  const login = Route.useRouteContext({select: (context) => context.login})
  const params = Route.useParams()
  const navigate = Route.useNavigate()
  return (
    <Show when={login()}>
      {(current) => (
        <EngineLoginDialog
          trust={current().trust()}
          onClose={() => void navigate({to: '/panel/$sessionId/$view', params: params(), replace: true})}
        />
      )}
    </Show>
  )
}
