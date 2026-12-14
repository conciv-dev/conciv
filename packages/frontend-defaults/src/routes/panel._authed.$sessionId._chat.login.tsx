import {createFileRoute, linkOptions, redirect} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {Show, type JSX} from 'solid-js'
import {EngineLoginDialog, loggedIn} from '../app/engine-login.js'
import {useLogin} from '../app/login-provider.js'

export const Route = createFileRoute('/panel/_authed/$sessionId/_chat/login')({
  beforeLoad: async ({context, params}) => {
    if (await loggedIn(context.conciv)) throw redirect({state: SYSTEM_MOVE, to: '/panel/$sessionId', params})
  },
  component: ChatLoginRoute,
})

function ChatLoginRoute(): JSX.Element {
  const {login} = useLogin()
  const params = Route.useParams()
  return (
    <Show when={login}>
      {(current) => (
        <EngineLoginDialog
          trust={current().trust()}
          close={linkOptions({to: '/panel/$sessionId', params: {sessionId: params().sessionId}})}
        />
      )}
    </Show>
  )
}
