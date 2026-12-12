import type {JSX, Ref} from 'solid-js'
import {TruncatedText} from '@conciv/ui-kit-system'
import {QUIET_MICROLABEL} from '../../styled/trace/trace-row.js'
import {StatusVisual} from '../primitives/status-visual.js'
import type {ToolStatus} from '../primitives/tool-status.js'

const FRAME = 'w-full min-w-0 rounded-sm border border-base overflow-hidden'
const TERMINAL_ICON = 'color-muted inline-flex shrink-0 items-center'

export const HEADER_ROW = 'flex items-center pad-optical-2.5 text-sm'

export const TERMINAL_HEADER = `${HEADER_ROW} border-b border-base`

export const TERMINAL_TITLE_TEXT = 'min-w-0 flex-1 truncate text-sm color-muted font-medium'

const TERMINAL_TITLE = `${TERMINAL_TITLE_TEXT} text-cap-box`

export function CardFrame(props: {ref?: Ref<HTMLDivElement>; class?: string; children: JSX.Element}): JSX.Element {
  return (
    <div ref={props.ref} class={`${FRAME}  ${props.class ?? ''}`}>
      {props.children}
    </div>
  )
}

export function TerminalCard(props: {
  icon: JSX.Element
  label: string
  title: string
  status: ToolStatus
  class?: string
  children?: JSX.Element
}): JSX.Element {
  return (
    <CardFrame class={props.class}>
      <div class={TERMINAL_HEADER}>
        <span class={TERMINAL_ICON} aria-hidden="true">
          {props.icon}
        </span>
        <span class={QUIET_MICROLABEL}>{props.label}</span>
        <TruncatedText class={TERMINAL_TITLE} text={props.title} />
        <StatusVisual status={props.status} form="dot" />
      </div>
      {props.children}
    </CardFrame>
  )
}
