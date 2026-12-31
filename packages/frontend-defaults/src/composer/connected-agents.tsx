import {For, type JSX, Show} from 'solid-js'
import {HoverCard} from '@conciv/ui-kit-chat'
import {AgentIcon} from '../lib/agent-icon.js'
import {useHubConnections} from './hub-connections.js'
import {Button, Progress, Tooltip} from '@conciv/ui-kit-system'

const ROW = 'contents'
const CHIP =
  'inline-flex items-center gap-[var(--optical-px)] pad-optical-1.5 select-none rounded-pill bg-hover color-muted'
const AGENT = 'inline-flex items-center gap-$optical-py rounded-pill focus-visible:outline-focus'
const ICON = 'inline-flex items-center justify-center size-1lh'
const AGENT_ICON = 'inline-flex items-center justify-center'
const ACTING_ICON = `${AGENT_ICON} anim-pulse`
const BAR =
  'absolute left-1/2 top-1/2 -translate-1/2 w-0.5 h-3 rounded-xs bg-current [transition:width_200ms_var(--ease-out),height_200ms_var(--ease-out),border-radius_200ms_var(--ease-out),rotate_200ms_var(--ease-out)] motion-reduce:[transition:none] group-data-[acting]:size-2'
const BAR_A = `${BAR} rotate-45 group-data-[acting]:rotate-90`
const BAR_B = `${BAR} -rotate-45 group-data-[acting]:rotate-0`
const CARD = 'flex flex-col w-full p-[var(--chat-trace-gutter)]'
const CARD_CONTENT = 'w-xs max-w-$available-width'
const NOTE = 'max-w-56 p-2 text-xs color-muted'
const DISCONNECT =
  'focus-ring size-1lh rounded-pill relative after:content-empty after:absolute after:-inset-3 hover:color-base'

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
          {(connection) => {
            const activity = () => activityFor(connection.harnessId)
            const label = () => (activity() ? `Stop ${connection.name}` : `Disconnect ${connection.name}`)
            return (
              <span class={CHIP}>
                <AgentLabel harnessId={connection.harnessId} name={connection.name} activity={activity()} />
                <Tooltip.Root>
                  <Tooltip.Trigger
                    asChild={(triggerProps) => (
                      <Button
                        {...triggerProps({
                          onClick: () => {
                            const acting = activity()
                            if (acting) acting.stop()
                            else hub.disconnect(connection, props.onDisconnected)
                          },
                        })}
                        variant="ghost"
                        size="none"
                        class={`${DISCONNECT} group`}
                        aria-label={label()}
                        data-acting={activity() ? '' : undefined}
                      >
                        <span class={BAR_A} aria-hidden="true" />
                        <span class={BAR_B} aria-hidden="true" />
                      </Button>
                    )}
                  />
                  <Tooltip.Content>{label()}</Tooltip.Content>
                </Tooltip.Root>
              </span>
            )
          }}
        </For>
        <For each={hub.disconnecting()}>{(agent) => <PendingChip label={`Disconnecting ${agent.name}…`} />}</For>
        <For each={hub.connecting()}>{(agent) => <PendingChip label={`Connecting ${agent.name}…`} />}</For>
      </div>
    </Show>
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
          <span class={props.activity ? ACTING_ICON : AGENT_ICON}>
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

function PendingChip(props: {label: string}): JSX.Element {
  return (
    <span class={CHIP} role="status" aria-live="polite">
      <span class={ICON} aria-hidden="true">
        <Progress.Root value={25} class="block [--size:0.75rem] [--thickness:0.125rem]">
          <Progress.Circle class="origin-center anim-compact">
            <Progress.CircleTrack class="stroke-current color-faint" />
            <Progress.CircleRange class="stroke-cap-round stroke-primary" />
          </Progress.Circle>
        </Progress.Root>
      </span>
      <span class="text-cap-box">{props.label}</span>
    </span>
  )
}
