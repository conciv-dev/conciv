import {Show, splitProps, type JSX} from 'solid-js'
import {Button, TruncatedText} from '@conciv/ui-kit-system'
import {FOCUS} from '../classes.js'
import {TRACE_INDENT, TRACE_LINE} from './trace-row.js'

const ROW = `${TRACE_LINE} ${TRACE_INDENT}`
const BUTTON = `inline-flex flex-none items-center justify-center pad-optical-2.25 rounded-chat-sm text-chat-sm font-medium leading-none cursor-pointer [font-family:var(--chat-font)] [background:var(--chat-fill)] [border:1px_solid_var(--chat-line)] text-chat-text hover:[background:var(--chat-fill-strong)] trans-chip motion-reduce:[transition:none] disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`
const HINT = 'text-cap-box flex-none text-chat-micro leading-none [font-family:var(--chat-mono)] text-chat-hint'
const EXPLAINER =
  'text-cap-box flex-1 min-w-0 truncate text-chat-sm leading-normal [font-family:var(--chat-font)] text-chat-text-2'

export function TraceActionRow(props: {
  label: string
  hint?: string
  explainer?: string
  disabled?: boolean
  onAction?: () => void
}): JSX.Element {
  const [local] = splitProps(props, ['label', 'hint', 'explainer', 'disabled', 'onAction'])
  return (
    <li class="list-none min-w-0 relative">
      <div class={ROW}>
        <Button variant="plain" size="none" class={BUTTON} disabled={local.disabled} onClick={() => local.onAction?.()}>
          {local.label}
        </Button>
        <Show when={local.hint}>{(hint) => <span class={HINT}>{hint()}</span>}</Show>
        <Show when={local.explainer}>{(explainer) => <TruncatedText class={EXPLAINER} text={explainer()} />}</Show>
      </div>
    </li>
  )
}
