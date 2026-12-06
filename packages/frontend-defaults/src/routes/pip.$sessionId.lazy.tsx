import {createLazyFileRoute, linkOptions} from '@tanstack/solid-router'
import {Show, createSignal, onCleanup, onMount, type JSX} from 'solid-js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {Portal} from 'solid-js/web'
import {Icon} from '@conciv/ui-kit-chat'
import {ButtonLabel, Empty, EnvironmentProvider, buttonClass} from '@conciv/ui-kit-system'
import {useConnectionGeneration, useHostTheme, useSettings} from '../app/context.js'
import {PaneProvider} from '../app/pane-provider.js'
import {ChatPane} from '../pane/chat-pane.js'
import {RefreshButton} from '../shell/refresh-button.js'
import {openPipWindow, type PipWindow} from '../shell/pip.js'
import {NoticeSurface} from '../shell/notice-context.js'
import {EngineStaleNotice, EngineUnreachableNotice} from '../shell/engine-notice.js'
import {PluginSession} from '../shell/plugin-surfaces.js'
import {PluginStyles} from '@internal/frontend-app-api/plugin/render'
import {Link} from '../lib/link.js'

const PIP_ACTION =
  'text-chat-text-2 text-sm leading-3.5 pad-optical-2.5 svg:icon-line hover:text-chat-text hover:bg-chat-fill-strong'
const POPPED_OUT = 'fixed inset-0 pointer-events-auto bg-chat-bg text-chat-text'

export const Route = createLazyFileRoute('/pip/$sessionId')({component: PipSession})

function PipSession(): JSX.Element {
  const params = Route.useParams()
  const navigate = Route.useNavigate()
  const settings = useSettings()
  const generation = useConnectionGeneration()
  const theme = useHostTheme()
  const [pip, setPip] = createSignal<PipWindow | null>(null)
  const paneKey = () => {
    const sessionId = params().sessionId
    return sessionId ? {sessionId, generation: generation()} : undefined
  }
  const inline = (search: {popOut?: 'lost'}) =>
    linkOptions({
      to: '/panel/$sessionId',
      params: {sessionId: params().sessionId},
      search: {...search, open: true},
    })
  const returnInline = (search: {popOut?: 'lost'}) => void navigate({...inline(search), replace: true})

  onMount(() => {
    const opened = openPipWindow({title: 'conciv', theme})
    if (!opened) {
      returnInline({popOut: 'lost'})
      return
    }
    makeEventListener(opened.win, 'pagehide', () => {
      setPip(null)
      returnInline({})
    })
    setPip(opened)
  })
  onCleanup(() => pip()?.close())

  return (
    <>
      <Show when={settings.surface === 'dock' && pip()}>
        <Empty.Root
          class={POPPED_OUT}
          asChild={(rootProps) => <section {...rootProps({'aria-label': 'conciv chat agent'})} />}
        >
          <Empty.Header>
            <Empty.Media variant="icon">
              <Icon name="picture-in-picture-2" />
            </Empty.Media>
            <Empty.Title>Chat is popped out</Empty.Title>
            <Empty.Description>Keep chatting in the popped-out window, or bring it back here.</Empty.Description>
          </Empty.Header>
          <Empty.Content>
            <Link {...inline({})} class={buttonClass({variant: 'outline', class: 'min-h-11'})}>
              <ButtonLabel>Bring it back</ButtonLabel>
            </Link>
          </Empty.Content>
        </Empty.Root>
      </Show>
      <Show when={pip()} keyed>
        {(target) => (
          <Portal mount={target.wrap}>
            <EnvironmentProvider value={() => target.root}>
              <PluginStyles root={target.root} />
              <Show when={paneKey()} keyed>
                {(key) => (
                  <PaneProvider sessionId={key.sessionId}>
                    <PluginSession sessionId={key.sessionId} />
                    <div class="container-size flex flex-col h-full min-h-0 bg-chat-panel text-chat-text font-chat text-chat-body leading-chat">
                      <EngineStaleNotice />
                      <EngineUnreachableNotice />
                      <div class="flex justify-end px-2 py-1">
                        <RefreshButton class={PIP_ACTION} />
                      </div>
                      <NoticeSurface />
                      <ChatPane sessionId={key.sessionId} />
                    </div>
                  </PaneProvider>
                )}
              </Show>
            </EnvironmentProvider>
          </Portal>
        )}
      </Show>
    </>
  )
}
