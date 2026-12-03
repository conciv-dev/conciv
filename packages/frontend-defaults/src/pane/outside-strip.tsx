import {createMemo, Match, Show, Switch, type JSX} from 'solid-js'
import {createPolled} from '@solid-primitives/timer'
import {z} from 'zod'
import {formatElapsed} from '@conciv/ui-kit-chat'
import {genericToolHeadline, shortToolLabel} from '@conciv/ui-kit-chat/tools'
import type {OutsideCall} from '@conciv/types/chat-event-types'
import type {ChatMessage, ToolCallPart} from '@conciv/types/chat-message-types'
import {AgentIcon} from '../composer/connected-agents.js'
import {useHubConnections} from '../composer/hub-connections.js'
import {ACTION, HEADER, HEADER_META, STRIP, TEXT} from './queue-strip.js'

type OutsideStripProps = {
  calls: readonly OutsideCall[]
  messages: readonly ChatMessage[]
  onStop: (runId: string) => void
}

const OUTSIDE_AGENT = 'An outside agent'
const CLOSE_MS = 4000
const TICK_MS = 1000

const STOP = `${ACTION} [font-family:var(--chat-mono)] uppercase tracking-[0.1em] [color:var(--chat-text-2)] hover:[color:var(--chat-danger)]`
const DOT = 'flex-none size-1.5 rounded-full [background:var(--chat-status-running)] anim-pulse'
const NAME = 'font-semibold [color:var(--chat-text)]'
const DONE = '[color:var(--chat-success)]'
const FAILED = '[color:var(--chat-danger)]'

const ChildPartSchema = z.object({metadata: z.object({parentToolCallId: z.string()})})

function isToolCall(part: ChatMessage['parts'][number]): part is ToolCallPart {
  return part.type === 'tool-call'
}

function readAction(messages: readonly ChatMessage[], callId: string): string | null {
  const parts = messages.flatMap((message) => message.parts.filter(isToolCall))
  const children = parts.filter((part) => ChildPartSchema.safeParse(part).data?.metadata.parentToolCallId === callId)
  const part = children.at(-1) ?? parts.find((candidate) => candidate.id === callId)
  if (part === undefined) return null
  return [shortToolLabel(part.name), genericToolHeadline(part).target].filter(Boolean).join(' ')
}

function isRecent(call: OutsideCall, now: number): boolean {
  return call.phase === 'running' || (call.finishedAt !== null && now - call.finishedAt < CLOSE_MS)
}

export function OutsideStrip(props: OutsideStripProps): JSX.Element {
  const hub = useHubConnections()
  const agentName = (client: string | null): string =>
    client === null
      ? OUTSIDE_AGENT
      : (hub.connections().find((connection) => connection.harnessId === client)?.name ?? client)
  const now = createPolled(
    () => Date.now(),
    () => (props.calls.some((call) => isRecent(call, Date.now())) ? TICK_MS : false),
  )
  const shown = createMemo(
    () =>
      props.calls.findLast((call) => call.phase === 'running') ?? props.calls.findLast((call) => isRecent(call, now())),
  )
  return (
    <Show when={shown()}>
      {(call) => {
        const name = () => agentName(call().client)
        const action = () => readAction(props.messages, call().callId) ?? 'working'
        const elapsed = () => formatElapsed((call().finishedAt ?? now()) - call().startedAt)
        return (
          <div class={STRIP}>
            <div class={HEADER}>
              <AgentIcon harnessId={call().client ?? ''} />
              <Show when={call().phase === 'running'}>
                <span class={DOT} aria-hidden="true" />
              </Show>
              <p role="status" class={`${TEXT} m-0`}>
                <strong class={NAME}>{name()}</strong>{' '}
                <Switch>
                  <Match when={call().phase === 'running'}>{action()}…</Match>
                  <Match when={call().phase === 'completed'}>
                    <span class={DONE}>✓ {action()}</span>
                  </Match>
                  <Match when={call().phase === 'failed'}>
                    <span class={FAILED}>✕ {action()} failed</span>
                  </Match>
                  <Match when={call().phase === 'aborted'}>stopped: {action()}</Match>
                </Switch>
              </p>
              <span class={HEADER_META}>{elapsed()}</span>
              <Show when={call().phase === 'running'}>
                <button
                  type="button"
                  class={STOP}
                  aria-label={`Stop ${name()}`}
                  onClick={() => props.onStop(call().runId)}
                >
                  Stop
                </button>
              </Show>
            </div>
          </div>
        )
      }}
    </Show>
  )
}
