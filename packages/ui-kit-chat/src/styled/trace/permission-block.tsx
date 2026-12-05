import {Show, splitProps, type JSX} from 'solid-js'
import Ban from 'lucide-solid/icons/ban'
import {makeEventListener} from '@solid-primitives/event-listener'
import type {ToolCallPart} from '@conciv/types/chat-message-types'
import type {ToolViewCtx} from '@conciv/types/tool-view-types'
import {Button} from '@conciv/ui-kit-system'
import {Permission, usePermission} from '../../tools/primitives/permission.js'
import {OUTCOME_TONE} from '../../tools/primitives/tool-presentation.js'
import {FOCUS} from '../classes.js'
import {TRACE_INDENT, TRACE_MICROLABEL} from './trace-row.js'
import {RAIL_MARK} from './rail.js'

const FRAME =
  'flex flex-col gap-2 flex-1 min-w-0 rounded-chat-sm px-3 py-2 [background:var(--chat-perm-bg)] [border:1px_solid_var(--chat-perm-line)]'
const HEADER = 'flex items-center gap-1.5 min-w-0'
const HEADER_LABEL = `${TRACE_MICROLABEL} text-chat-perm-label`
const WARN_GLYPH = 'text-cap-box select-none flex-none text-chat-xs leading-none text-chat-perm-label'
const TARGET = 'min-w-0 break-all text-chat-sm leading-normal [font-family:var(--chat-mono)] text-chat-target'
const EXPLANATION = 'min-w-0 text-chat-md leading-snug [font-family:var(--chat-font)] text-chat-text-2'
const ACTIONS = 'flex flex-wrap items-center gap-2'
const BUTTON_SHAPE = `inline-flex items-center pad-optical-2.75 rounded-chat-sm text-chat-sm font-medium leading-none [font-family:var(--chat-font)] trans-chip motion-reduce:[transition:none] ${FOCUS}`
const BUTTON_BASE = `${BUTTON_SHAPE} cursor-pointer`
const APPROVE = `${BUTTON_BASE} [background:var(--chat-perm-chip-bg)] [border:1px_solid_var(--chat-perm-line)] text-chat-perm-label hover:[background:var(--chat-perm-bg)] hover:[border-color:var(--chat-warn)]`
const DENY = `${BUTTON_BASE} [border:1px_solid_transparent] text-chat-text-2 hover:[background:var(--chat-fill)] hover:[border-color:var(--chat-line)]`
const ALWAYS = `${BUTTON_BASE} [border:1px_solid_var(--chat-line)] text-chat-text-2 hover:[background:var(--chat-fill)] hover:[border-color:var(--chat-perm-line)]`
const HINT = 'text-cap-box select-none text-chat-micro leading-none [font-family:var(--chat-mono)] opacity-70'
const REQUEST_ITEM = 'list-none min-w-0 relative'
const REQUEST_LINE = 'relative flex min-w-0 items-start [--rail-at:calc(var(--chat-trace-gutter)/2)]'

const DECISION_MESSAGE = {approved: 'Allowed the request', denied: 'Denied the request'} as const

const DECIDED = `${BUTTON_SHAPE} [background:transparent] [border:1px_solid_transparent]`

const DECISION_CHIP = {
  approved: {label: 'Allowed', class: `${DECIDED} text-chat-text-2`},
  denied: {label: 'Denied', class: `${DECIDED} ${OUTCOME_TONE.error.text}`},
} as const

function Block(props: {target: string; explanation?: string}): JSX.Element {
  const [local] = splitProps(props, ['target', 'explanation'])
  const permission = usePermission()
  const decision = () => permission.decision()
  const bindKeys = (element: HTMLDivElement) => {
    makeEventListener(element, 'keydown', (event) => {
      if (!permission.pending()) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        permission.reject()
        return
      }
      if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return
      event.preventDefault()
      permission.approve()
    })
  }
  return (
    <Show when={permission.pending() || decision() !== undefined}>
      <li class={REQUEST_ITEM} data-agent-hidden="">
        <div class={`${REQUEST_LINE}  ${TRACE_INDENT}  ${RAIL_MARK}`}>
          <div
            ref={bindKeys}
            role="group"
            aria-label="Permission request"
            tabindex={permission.pending() ? '0' : undefined}
            class={`${FRAME}  ${FOCUS}`}
          >
            <div class={HEADER}>
              <span class={WARN_GLYPH} aria-hidden="true">
                ⚠
              </span>
              <span class={HEADER_LABEL}>Permission</span>
            </div>
            <p class={TARGET}>{local.target}</p>
            <Show when={local.explanation}>{(explanation) => <p class={EXPLANATION}>{explanation()}</p>}</Show>
            <div class={ACTIONS}>
              <Show
                when={permission.pending()}
                fallback={
                  <Show when={decision()}>
                    {(settled) => (
                      <span class={DECISION_CHIP[settled()].class}>
                        <Show when={settled() === 'denied'}>
                          <Ban class="icon-line shrink-0" aria-hidden="true" />
                        </Show>
                        <span class="text-cap-box">{DECISION_CHIP[settled()].label}</span>
                      </span>
                    )}
                  </Show>
                }
              >
                <Button variant="plain" size="none" class={APPROVE} onClick={permission.approve}>
                  Allow once
                  <span class={HINT} aria-hidden="true">
                    ⌘⏎
                  </span>
                </Button>
                <Show when={permission.savable()}>
                  <Button
                    variant="plain"
                    size="none"
                    class={ALWAYS}
                    title="Allows this in this project from now on"
                    onClick={permission.always}
                  >
                    Allow always
                  </Button>
                </Show>
                <Button variant="plain" size="none" class={DENY} onClick={permission.reject}>
                  Deny
                  <span class={HINT} aria-hidden="true">
                    esc
                  </span>
                </Button>
              </Show>
            </div>
          </div>
        </div>
        <p role="status" aria-live="polite" class="sr-only">
          <Show when={decision()}>{(settled) => DECISION_MESSAGE[settled()]}</Show>
        </p>
      </li>
    </Show>
  )
}

export function TracePermissionBlock(props: {
  part: ToolCallPart
  ctx: ToolViewCtx
  target: string
  explanation?: string
}): JSX.Element {
  const [local] = splitProps(props, ['part', 'ctx', 'target', 'explanation'])
  return (
    <Permission.Root part={local.part} ctx={local.ctx}>
      <Block target={local.target} explanation={local.explanation} />
    </Permission.Root>
  )
}
