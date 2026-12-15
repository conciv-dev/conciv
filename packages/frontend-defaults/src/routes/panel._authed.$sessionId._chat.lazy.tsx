import {Outlet, createLazyFileRoute, getRouteApi} from '@tanstack/solid-router'
import {Show, type JSX} from 'solid-js'
import {CHAT_VIEW_ID} from '@internal/frontend-app-api/lib/view-tab-ids'
import {ChatPane} from '../pane/chat-pane.js'

const sessionRoute = getRouteApi('/panel/_authed/$sessionId')

export const Route = createLazyFileRoute('/panel/_authed/$sessionId/_chat')({component: ChatPaneRoute})

function ChatPaneRoute(): JSX.Element {
  const params = Route.useParams()
  const session = sessionRoute.useLoaderData()
  return (
    <>
      <Show when={params().sessionId} keyed>
        {(sessionId) => <ChatPane sessionId={sessionId} session={session()} viewTab={CHAT_VIEW_ID} />}
      </Show>
      <Outlet />
    </>
  )
}
