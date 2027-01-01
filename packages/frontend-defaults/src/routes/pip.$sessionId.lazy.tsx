import {Portal} from 'solid-js/web'
import {Link} from '../lib/link.js'
import {Icon} from '@conciv/ui-kit-chat'
import {useQuery} from '@conciv/client/solid'
import {ChatPane} from '../pane/chat-pane.js'
import {leaveOnEscape} from '../lib/escape.js'
import {useRpc} from '../app/engine-provider.js'
import {useWidgetAddress} from '../lib/navigate.js'
import {PaneProvider} from '../app/pane-provider.js'
import {RefreshButton} from '../shell/refresh-button.js'
import {NoticeSurface} from '../shell/notice-context.js'
import {PluginSession} from '../shell/plugin-surfaces.js'
import {openPipWindow, type PipWindow} from '../shell/pip.js'
import {EngineUnreachableNotice} from '../shell/engine-notice.js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {PluginStyles} from '@internal/frontend-app-api/plugin/render'
import {createLazyFileRoute, linkOptions} from '@tanstack/solid-router'
import {useHostTheme, useSettings} from '../app/preferences-provider.js'
import {createSignal, type JSX, onCleanup, onMount, Show} from 'solid-js'
import {buttonClass, ButtonLabel, Empty, EnvironmentProvider} from '@conciv/ui-kit-system'

const POPPED_OUT = 'fixed inset-0 pointer-events-auto bg-secondary color-base'

export const Route = createLazyFileRoute('/pip/$sessionId')({component: PipSession})

function PipSession(): JSX.Element {
  const params = Route.useParams()
  const {navigate} = useWidgetAddress('pip')

  const settings = useSettings()
  const theme = useHostTheme()
  const {utils} = useRpc()
  const session = useQuery(() => utils.sessions.get.queryOptions({input: {sessionId: params().sessionId}}))
  const row = () => (session.isSuccess || session.isRefetchError ? session.data : undefined)
  const [pip, setPip] = createSignal<PipWindow | null>(null)
  const inline = (search: {popOut?: 'lost'}) =>
    linkOptions({
      to: '/panel/$sessionId',
      params: {sessionId: params().sessionId},
      search: {...search, open: true, new: row() === undefined ? params().sessionId : undefined},
    })
  const returnInline = (search: {popOut?: 'lost'}) => navigate({...inline(search), replace: true})
  const escape = leaveOnEscape(() => navigate(inline({})))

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
          asChild={(rootProps) => <section {...rootProps({'aria-label': 'conciv chat agent', onKeyDown: escape})} />}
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
              <Show when={params().sessionId} keyed>
                {(sessionId) => (
                  <PaneProvider sessionId={sessionId} session={row()}>
                    <PluginSession sessionId={sessionId} />
                    <div class="[container-type:size] flex flex-col h-full min-h-0 bg-base color-base font-sans text-base leading-chat">
                      <EngineUnreachableNotice />
                      <div class="flex justify-end px-2 py-1">
                        <RefreshButton size="icon" />
                      </div>
                      <NoticeSurface />
                      <ChatPane sessionId={sessionId} session={row()} />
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
