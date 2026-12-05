import {createFileRoute, redirect} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {Show, type JSX} from 'solid-js'
import {EngineLoginDialog, loggedIn} from '../app/engine-login.js'

export const Route = createFileRoute('/panel/_authed/$sessionId/_chat/login')({
  beforeLoad: async ({context, params}) => {
    if (await loggedIn(context)) throw redirect({state: SYSTEM_MOVE, to: '/panel/$sessionId', params, replace: true})
  },
  component: ChatLoginRoute,
})

function ChatLoginRoute(): JSX.Element {
  const login = Route.useRouteContext({select: (context) => context.login})
  const params = Route.useParams()
  const navigate = Route.useNavigate()
  return (
    <Show when={login()}>
      {(current) => (
        <EngineLoginDialog
          trust={current().trust()}
          onClose={() =>
            void navigate({to: '/panel/$sessionId', params: {sessionId: params().sessionId}, replace: true})
          }
        />
      )}
    </Show>
  )
}
