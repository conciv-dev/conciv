import {createSignal, createUniqueId, type JSX, For, Show} from 'solid-js'
import {ComposerActions as Action} from '@conciv/ui-kit-chat'
import Crosshair from 'lucide-solid/icons/crosshair'
import FoldVertical from 'lucide-solid/icons/fold-vertical'
import SquarePen from 'lucide-solid/icons/square-pen'
import {GrabPicker} from '@conciv/frontend-plugin-api/grab'
import {usePluginHost} from '@internal/frontend-app-api/plugin/host'
import {useReportFailure} from '../shell/notice-context.js'
import {buttonClass, Menu, Tooltip} from '@conciv/ui-kit-system'
import Plug from 'lucide-solid/icons/plug'
import {useHubConnections} from './hub-connections.js'

const MENU_LABEL = 'Connect agents'

function ConnectAgentsMenu(props: {class: string}): JSX.Element {
  const hub = useHubConnections()
  const triggerId = createUniqueId()
  return (
    <Show when={hub.installs().length > 0}>
      <Action.Action priority={10}>
        <Action.Inline>
          <Menu.Root ids={{trigger: triggerId}}>
            <Tooltip.Root ids={{trigger: triggerId}}>
              <Tooltip.Trigger
                class={buttonClass({variant: 'ghost', size: 'icon-custom', class: props.class})}
                aria-label={MENU_LABEL}
                asChild={(triggerProps) => (
                  <Menu.Trigger
                    asChild={(menuProps) => (
                      <button {...triggerProps(menuProps())} aria-busy={hub.connecting().length > 0}>
                        <Plug class="size-5 block" aria-hidden="true" />
                      </button>
                    )}
                  />
                )}
              />
              <Tooltip.Content>{MENU_LABEL}</Tooltip.Content>
            </Tooltip.Root>
            <Menu.Positioner>
              <Menu.Content aria-label={MENU_LABEL}>
                <For each={hub.installs()}>
                  {(install) => (
                    <Menu.Item
                      value={install.harnessId}
                      disabled={hub.busy(install.harnessId)}
                      onSelect={() => hub.connect(install)}
                    >
                      <Plug class="size-4 block" aria-hidden="true" />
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
              <Plug class="size-4 block" aria-hidden="true" />
            </Action.ActionMenuItem>
          )}
        </For>
      </Action.Action>
    </Show>
  )
}

const ACT =
  'size-8 rounded-chat-pill border-none bg-transparent color-muted cursor-pointer shrink-0 inline-flex items-center justify-center trans-color-bg hover:color-base hover:bg-active'

function busyClass(busy: boolean): string {
  return busy ? `${ACT} opacity-60 cursor-progress` : ACT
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
        class={busyClass(picking())}
        onClick={() => void pick()}
      >
        <Crosshair class="size-5 block" />
      </Action.ActionButton>
      <Action.ActionButton priority={30} tooltip="Start a new session" class={ACT} onClick={() => props.onNewSession()}>
        <SquarePen class="size-5 block" />
      </Action.ActionButton>
      <Action.ActionButton
        priority={20}
        disabled={() => props.compacting}
        tooltip="Compress the conversation"
        class={busyClass(props.compacting)}
        onClick={() => props.onCompact()}
      >
        <FoldVertical class="size-5 block" />
      </Action.ActionButton>
      <ConnectAgentsMenu class={ACT} />
    </>
  )
}
