import {For, Show, type JSX} from 'solid-js'
import {HoverCard, Progress, TooltipIconButton} from '@conciv/ui-kit-system'
import Plug from 'lucide-solid/icons/plug'
import {Clawd} from './clawd/clawd.js'
import {useHubConnections} from './hub-connections.js'

const ROW = 'contents'
const CHIP = 'inline-flex items-center pad-optical-1.5 select-none rounded-chat-pill bg-chat-fill text-chat-text-2'
const AGENT =
  'inline-flex items-center gap-[var(--optical-px)] rounded-chat-pill focus-visible:[outline:var(--chat-focus)]'
const ICON =
  'inline-flex items-center justify-center h-[1lh] min-w-[1lh] mx-[calc(var(--optical-py)-var(--optical-px))]'
const ACTING_ICON = `${ICON} anim-pulse`
const BAR =
  'absolute left-1/2 top-1/2 -translate-1/2 w-0.375 h-2.75 rounded-xs bg-current trans-morph group-data-[acting]:size-2'
const BAR_A = `${BAR} rotate-45 group-data-[acting]:rotate-90`
const BAR_B = `${BAR} -rotate-45 group-data-[acting]:rotate-0`
const CARD = 'flex flex-col w-full p-chat-gutter'
const CARD_CONTENT = 'w-80 max-w-[var(--available-width)]'
const NOTE = 'max-w-60 p-2 text-chat-xs text-chat-text-2'
const DISCONNECT =
  'icon-line rounded-chat-pill relative after:content-[""] after:absolute after:-inset-3 text-chat-text-3 hover:text-chat-text-hi'

export type AgentActivity = {
  readonly harnessId: string
  readonly stop: () => void
  readonly card: () => JSX.Element
}

export function ConnectedAgents(props: {acting: AgentActivity | undefined; onDisconnected: () => void}): JSX.Element {
  const hub = useHubConnections()
  const settled = () => hub.connections().filter((connection) => !hub.busy(connection.harnessId))
  const visible = () => settled().length + hub.connecting().length + hub.disconnecting().length > 0
  const activityFor = (harnessId: string) => (props.acting?.harnessId === harnessId ? props.acting : undefined)
  return (
    <Show when={visible()}>
      <div class={ROW} role="group" aria-label="Connected agents">
        <For each={settled()}>
          {(connection) => (
            <span class={CHIP}>
              <AgentLabel
                harnessId={connection.harnessId}
                name={connection.name}
                activity={activityFor(connection.harnessId)}
              />
              <AgentButton
                name={connection.name}
                activity={activityFor(connection.harnessId)}
                onDisconnect={() => hub.disconnect(connection, props.onDisconnected)}
              />
            </span>
          )}
        </For>
        <For each={hub.disconnecting()}>{(agent) => <PendingChip label={`Disconnecting ${agent.name}…`} />}</For>
        <For each={hub.connecting()}>{(agent) => <PendingChip label={`Connecting ${agent.name}…`} />}</For>
      </div>
    </Show>
  )
}

function AgentButton(props: {
  name: string
  activity: AgentActivity | undefined
  onDisconnect: () => void
}): JSX.Element {
  return (
    <TooltipIconButton
      tooltip={props.activity ? `Stop ${props.name}` : `Disconnect ${props.name}`}
      class={`${DISCONNECT} group`}
      data-acting={props.activity ? '' : undefined}
      onClick={() => (props.activity ? props.activity.stop() : props.onDisconnect())}
    >
      <span class={BAR_A} aria-hidden="true" />
      <span class={BAR_B} aria-hidden="true" />
    </TooltipIconButton>
  )
}

function agentTooltip(name: string): string {
  return `${name} can work in this tab from outside conciv`
}

function AgentLabel(props: {harnessId: string; name: string; activity: AgentActivity | undefined}): JSX.Element {
  return (
    <HoverCard
      label={props.name}
      openDelay={400}
      triggerClass={AGENT}
      positioning={{placement: 'top-start'}}
      class={props.activity ? CARD_CONTENT : undefined}
      trigger={
        <>
          <span class={props.activity ? ACTING_ICON : ICON}>
            <AgentIcon harnessId={props.harnessId} />
          </span>
          <span class="text-cap-box">{props.name}</span>
        </>
      }
    >
      <Show when={props.activity} fallback={<p class={NOTE}>{agentTooltip(props.name)}</p>}>
        {(activity) => <div class={CARD}>{activity().card()}</div>}
      </Show>
    </HoverCard>
  )
}

function AgentIcon(props: {harnessId: string}): JSX.Element {
  return (
    <Show when={props.harnessId === 'claude'} fallback={<Plug class="size-3 block shrink-0" aria-hidden="true" />}>
      <Clawd class="h-3.5 w-auto block shrink-0" />
    </Show>
  )
}

function PendingChip(props: {label: string}): JSX.Element {
  return (
    <span class={CHIP} role="status" aria-live="polite">
      <span class={ICON} aria-hidden="true">
        <Progress.Root value={25} class="block [--size:0.75rem] [--thickness:0.125rem]">
          <Progress.Circle class="[transform-origin:center] anim-compact">
            <Progress.CircleTrack class="stroke-chat-line-2" />
            <Progress.CircleRange class="[stroke-linecap:round] stroke-chat-accent" />
          </Progress.Circle>
        </Progress.Root>
      </span>
      <span class="text-cap-box">{props.label}</span>
    </span>
  )
}
