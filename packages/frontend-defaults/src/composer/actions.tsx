import {createSignal, createUniqueId, type JSX, For, Show} from 'solid-js'
import {ComposerActions as Action} from '@conciv/ui-kit-chat'
import Crosshair from 'lucide-solid/icons/crosshair'
import FoldVertical from 'lucide-solid/icons/fold-vertical'
import SquarePen from 'lucide-solid/icons/square-pen'
import {GrabPicker} from '@conciv/frontend-plugin-api/grab'
import {usePluginHost} from '@internal/frontend-app-api/plugin/host'
import {useReportFailure} from '../shell/notice-context.js'
import {Menu, TooltipIconButtonSlot} from '@conciv/ui-kit-system'
import Plug from 'lucide-solid/icons/plug'
import {useHubConnections} from './hub-connections.js'

const MENU_LABEL = 'Connect agents'
const ACTION_BUTTON =
  'size-8 rounded-pill shrink-0 not-disabled:aria-busy:opacity-60 not-disabled:aria-busy:cursor-progress'
const ACTION_ICON = 'size-5 block'
const MENU_ICON = 'size-4 block'

function ConnectAgentsMenu(props: {class: string}): JSX.Element {
  const hub = useHubConnections()
  const triggerId = createUniqueId()
  return (
    <Show when={hub.installs().length > 0}>
      <Action.Action priority={10}>
        <Action.Inline>
          <Menu.Root ids={{trigger: triggerId}}>
            <TooltipIconButtonSlot id={triggerId} tooltip={MENU_LABEL} size="none" class={props.class}>
              {(triggerProps) => (
                <Menu.Trigger
                  asChild={(menuProps) => (
                    <button {...triggerProps(menuProps())} aria-busy={hub.connecting().length > 0}>
                      <Plug class={ACTION_ICON} aria-hidden="true" />
                    </button>
                  )}
                />
              )}
            </TooltipIconButtonSlot>
            <Menu.Positioner>
              <Menu.Content aria-label={MENU_LABEL}>
                <For each={hub.installs()}>
                  {(install) => (
                    <Menu.Item
                      value={install.harnessId}
                      disabled={hub.busy(install.harnessId)}
                      onSelect={() => hub.connect(install)}
                    >
                      <Plug class={MENU_ICON} aria-hidden="true" />
                      Connect {install.name}
                    </Menu.Item>
                  )}
                </For>
              </Menu.Content>
            </Menu.Positioner>
          </Menu.Root>
        </Action.Inline>
        <For each={hub.installs()}>
          {(install) => (
            <Action.ActionMenuItem
              label={`Connect ${install.name}`}
              disabled={hub.busy(install.harnessId)}
              onSelect={() => hub.connect(install)}
            >
              <Plug class={MENU_ICON} aria-hidden="true" />
            </Action.ActionMenuItem>
          )}
        </For>
      </Action.Action>
    </Show>
  )
}

export function ComposerActions(props: {
  compacting: boolean
  onCompact: () => void
  onNewSession: () => void
  onGrabbed: () => void
}): JSX.Element {
  const host = usePluginHost()
  const reportFailure = useReportFailure()
  const picker = () => host.list(GrabPicker).at(0)
  const grabDisabled = () => {
    const current = picker()
    return current ? !(current.grabbable?.() ?? true) : true
  }

  const [picking, setPicking] = createSignal(false)
  const pick = async () => {
    setPicking(true)
    try {
      const picked = await picker()?.pick()
      if (picked) props.onGrabbed()
    } catch (error) {
      reportFailure('Couldn’t grab that element. Try again.', error)
    } finally {
      setPicking(false)
    }
  }

  return (
    <>
      <Action.ActionButton
        priority={40}
        disabled={grabDisabled}
        tooltip={grabDisabled() ? 'Nothing on this screen to select' : 'Select an element from the page'}
        busy={picking()}
        class={ACTION_BUTTON}
        onClick={() => void pick()}
      >
        <Crosshair class={ACTION_ICON} />
      </Action.ActionButton>
      <Action.ActionButton
        priority={30}
        tooltip="Start a new session"
        class={ACTION_BUTTON}
        onClick={() => props.onNewSession()}
      >
        <SquarePen class={ACTION_ICON} />
      </Action.ActionButton>
      <Action.ActionButton
        priority={20}
        disabled={() => props.compacting}
        tooltip="Compress the conversation"
        busy={props.compacting}
        class={ACTION_BUTTON}
        onClick={() => props.onCompact()}
      >
        <FoldVertical class={ACTION_ICON} />
      </Action.ActionButton>
      <ConnectAgentsMenu class={ACTION_BUTTON} />
    </>
  )
}
