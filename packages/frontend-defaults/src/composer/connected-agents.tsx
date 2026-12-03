import {For, Show, type JSX} from 'solid-js'
import {Progress, Tooltip, TooltipIconButton} from '@conciv/ui-kit-system'
import Plug from 'lucide-solid/icons/plug'
import X from 'lucide-solid/icons/x'
import {Clawd} from './clawd/clawd.js'
import {useHubConnections} from './hub-connections.js'

const ROW = 'contents'
const CHIP_BASE =
  'inline-flex items-center gap-1 min-h-6 ps-1.5 select-none rounded-chat-pill bg-chat-fill text-chat-text-2'
const CHIP = `${CHIP_BASE} pe-0.5`
const PLAIN_CHIP = `${CHIP_BASE} pe-2`
const AGENT = 'inline-flex items-center gap-1 rounded-chat-pill focus-visible:[outline:var(--chat-focus)]'
const ACTING_ICON = 'inline-flex anim-pulse'
const DISCONNECT =
  'size-5 rounded-chat-pill relative after:content-[""] after:absolute after:-inset-3 text-chat-text-3 hover:text-chat-text-hi'

export function ConnectedAgents(props: {acting: string | undefined; onDisconnected: () => void}): JSX.Element {
  const hub = useHubConnections()
  const settled = () => hub.connections().filter((connection) => !hub.busy(connection.harnessId))
  const visible = () => settled().length + hub.connecting().length + hub.disconnecting().length > 0
  return (
    <Show when={visible()}>
      <div class={ROW} role="group" aria-label="Connected agents">
        <For each={settled()}>
          {(connection) => (
            <span class={CHIP}>
              <AgentLabel
                harnessId={connection.harnessId}
                name={connection.name}
                acting={props.acting === connection.harnessId}
              />
              <TooltipIconButton
                tooltip={`Disconnect ${connection.name}`}
                class={DISCONNECT}
                onClick={() => hub.disconnect(connection, props.onDisconnected)}
              >
                <X class="size-3 block" aria-hidden="true" />
              </TooltipIconButton>
            </span>
          )}
        </For>
        <For each={hub.disconnecting()}>{(agent) => <PendingChip label={`Disconnecting ${agent.name}…`} />}</For>
        <For each={hub.connecting()}>{(agent) => <PendingChip label={`Connecting ${agent.name}…`} />}</For>
      </div>
    </Show>
  )
}

function agentTooltip(name: string, acting: boolean): string {
  return acting
    ? `${name} is working in this tab from outside conciv`
    : `${name} can work in this tab from outside conciv`
}

function AgentLabel(props: {harnessId: string; name: string; acting: boolean}): JSX.Element {
  return (
    <Tooltip.Root openDelay={400}>
      <Tooltip.Trigger
        asChild={(triggerProps) => (
          <span {...triggerProps()} tabIndex={0} class={AGENT}>
            <span class={props.acting ? ACTING_ICON : 'inline-flex'}>
              <AgentIcon harnessId={props.harnessId} />
            </span>
            <span>{props.name}</span>
          </span>
        )}
      />
      <Tooltip.Positioner>
        <Tooltip.Content>{agentTooltip(props.name, props.acting)}</Tooltip.Content>
      </Tooltip.Positioner>
    </Tooltip.Root>
  )
}

export function AgentIcon(props: {harnessId: string}): JSX.Element {
  return (
    <Show when={props.harnessId === 'claude'} fallback={<Plug class="size-3 block shrink-0" aria-hidden="true" />}>
      <Clawd class="h-3.5 w-auto block shrink-0" />
    </Show>
  )
}

function PendingChip(props: {label: string}): JSX.Element {
  return (
    <span class={PLAIN_CHIP} role="status" aria-live="polite">
      <Progress.Root value={25} class="block [--size:0.75rem] [--thickness:0.125rem]" aria-hidden="true">
        <Progress.Circle class="[transform-origin:center] anim-compact">
          <Progress.CircleTrack class="stroke-chat-line-2" />
          <Progress.CircleRange class="[stroke-linecap:round] stroke-chat-accent" />
        </Progress.Circle>
      </Progress.Root>
      {props.label}
    </span>
  )
}
