import {Outlet, createLazyRoute} from '@tanstack/solid-router'
import {Show, type JSX} from 'solid-js'
import {useConnectionGeneration} from '../app/context.js'
import {ChatPane} from '../pane/chat-pane.js'
import {CHAT_VIEW_ID} from '@internal/frontend-app-api/lib/view-tab-ids'

export const PanelChatRoute = createLazyRoute('/panel/$sessionId/_chat')({component: ChatPaneRoute})

function ChatPaneRoute(): JSX.Element {
  const params = PanelChatRoute.useParams()
  const generation = useConnectionGeneration()
  const keyed = () => ({sessionId: params().sessionId, generation: generation()})
  return (
    <>
      <Show when={keyed()} keyed>
        {(value) => <ChatPane sessionId={value.sessionId} viewTab={CHAT_VIEW_ID} />}
      </Show>
      <Outlet />
    </>
  )
}
