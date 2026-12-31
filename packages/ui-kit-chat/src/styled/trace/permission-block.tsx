import {FOCUS} from '../classes.js'
import Ban from 'lucide-solid/icons/ban'
import {Button} from '@conciv/ui-kit-system'
import {TRACE_MICROLABEL} from './trace-row.js'
import {type JSX, Show, splitProps} from 'solid-js'
import type {ToolViewCtx} from '@conciv/types/tool-view-types'
import {makeEventListener} from '@solid-primitives/event-listener'
import type {ToolCallPart} from '@conciv/types/chat-message-types'
import {OUTCOME_TONE} from '../../tools/primitives/tool-presentation.js'
import {Permission, usePermission} from '../../tools/primitives/permission.js'

const FRAME = 'flex flex-col gap-2 flex-1 min-w-0 rounded-sm px-3 py-2 bg-warning-soft border border-base'
const HEADER = 'flex items-center gap-1.5 min-w-0'
const HEADER_LABEL = `${TRACE_MICROLABEL} color-warning`
const WARN_GLYPH = 'text-cap-box select-none flex-none text-xs leading-none color-warning'
const TARGET = 'min-w-0 break-all text-sm leading-normal font-mono color-base'
const EXPLANATION = 'min-w-0 text-sm leading-snug font-sans color-muted'
const ACTIONS = 'flex flex-wrap items-center gap-2'
const BUTTON_SHAPE = `inline-flex items-center pad-optical-2.75 rounded-sm text-sm font-medium leading-none font-sans trans-chip motion-reduce:transition-none ${FOCUS}`
const BUTTON_BASE = `${BUTTON_SHAPE} cursor-pointer`
const DENY = `${BUTTON_BASE} border border-transparent color-muted hover:bg-hover hover:border-base`
const ALWAYS = `${BUTTON_BASE} hover:border-base`
const HINT = 'text-cap-box select-none text-xs leading-none font-mono'
const REQUEST_ITEM = 'list-none min-w-0 relative'

const DECIDED = `${BUTTON_SHAPE} gap-[var(--optical-px)] bg-transparent border border-transparent`

const DECISION_CHIP = {
  approved: {label: 'Allowed', name: 'Permission allowed', class: `${DECIDED} color-muted`},
  denied: {label: 'Denied', name: 'Permission denied', class: `${DECIDED} ${OUTCOME_TONE.error.text}`},
} as const

function Block(props: {target: string; explanation?: string}): JSX.Element {
  const [local] = splitProps(props, ['target', 'explanation'])
  const permission = usePermission()
  const decision = () => permission.decision()
  const groupName = () => {
    const settled = decision()
    return settled === undefined ? 'Permission request' : DECISION_CHIP[settled].name
  }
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
        <div
          ref={bindKeys}
          role="group"
          aria-label={groupName()}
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
                        <Ban class="shrink-0" aria-hidden="true" />
                      </Show>
                      <span class="text-cap-box">{DECISION_CHIP[settled()].label}</span>
                    </span>
                  )}
                </Show>
              }
            >
              <Button variant="warn" size="none" class={BUTTON_BASE} onClick={permission.approve}>
                Allow once
                <span class={HINT} aria-hidden="true">
                  ⌘⏎
                </span>
              </Button>
              <Show when={permission.savable()}>
                <Button
                  variant="outline"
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
