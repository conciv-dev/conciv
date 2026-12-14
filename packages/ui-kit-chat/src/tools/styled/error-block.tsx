import {Show, splitProps, type JSX} from 'solid-js'
import type {ToolResultPart} from '@conciv/types/chat-message-types'
import {DANGER_TEXT_CLASS, OUTCOME_LABEL, OUTCOME_TONE} from '../primitives/tool-presentation.js'
import {cn} from '@conciv/ui-kit-system'

const LABEL_CLASS = 'text-cap-box uppercase text-xs leading-none tracking-chat-caps font-mono'
const OUTCOME_TEXT_CLASS = 'text-xs leading-chat-gutter whitespace-pre-wrap wrap-anywhere color-muted font-mono'
const WRAPPER_CLASS = 'flex flex-col gap-1.5 min-w-0'

export function ErrorBlock(props: {
  message: string
  label?: string
  outcome?: ToolResultPart['outcome']
  class?: string
}): JSX.Element {
  const [local] = splitProps(props, ['message', 'label', 'outcome', 'class'])
  const wrapperClass = (): string => cn(WRAPPER_CLASS, local.class)
  const labelClass = (): string => `${LABEL_CLASS} ${OUTCOME_TONE[local.outcome ?? 'error'].text}`
  return (
    <div class={wrapperClass()}>
      <p class={labelClass()}>{local.label ?? OUTCOME_LABEL[local.outcome ?? 'error']}</p>
      <Show when={local.message}>
        <p class={local.outcome === undefined ? DANGER_TEXT_CLASS : OUTCOME_TEXT_CLASS}>{local.message}</p>
      </Show>
    </div>
  )
}
