import {Outlet, createLazyFileRoute} from '@tanstack/solid-router'
import {Show, type JSX} from 'solid-js'
import {CHAT_VIEW_ID} from '@internal/frontend-app-api/lib/view-tab-ids'
import {usePane} from '../app/pane-context.js'
import {ChatPane} from '../pane/chat-pane.js'

export const Route = createLazyFileRoute('/panel/_authed/$sessionId/_chat')({component: ChatPaneRoute})

function ChatPaneRoute(): JSX.Element {
  const params = Route.useParams()
  const pane = usePane()
  return (
    <>
      <Show when={params().sessionId} keyed>
        {(sessionId) => <ChatPane sessionId={sessionId} session={pane.session()} viewTab={CHAT_VIEW_ID} />}
      </Show>
      <Outlet />
    </>
  )
}
