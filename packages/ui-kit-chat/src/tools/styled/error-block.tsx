import {Show, splitProps, type JSX} from 'solid-js'
import type {ToolResultPart} from '@conciv/types/chat-message-types'
import {DANGER_TEXT_CLASS, OUTCOME_TEXT} from '../../styled/classes.js'
import {TRACE_MICROLABEL} from '../../styled/trace/trace-row.js'
import {OUTCOME_LABEL, OUTCOME_TONE} from '../primitives/tool-presentation.js'

const OUTCOME_MESSAGE = `${OUTCOME_TEXT} color-muted`
const WRAPPER = 'flex flex-col gap-1.5 min-w-0'

export function ErrorBlock(props: {
  message: string
  label?: string
  outcome?: ToolResultPart['outcome']
  class?: string
}): JSX.Element {
  const [local] = splitProps(props, ['message', 'label', 'outcome', 'class'])
  const wrapperClass = (): string => `${WRAPPER} ${local.class ?? ''}`
  const labelClass = (): string => `${TRACE_MICROLABEL} ${OUTCOME_TONE[local.outcome ?? 'error'].text}`
  return (
    <div class={wrapperClass()}>
      <p class={labelClass()}>{local.label ?? OUTCOME_LABEL[local.outcome ?? 'error']}</p>
      <Show when={local.message}>
        <p class={local.outcome === undefined ? DANGER_TEXT_CLASS : OUTCOME_MESSAGE}>{local.message}</p>
      </Show>
    </div>
  )
}
