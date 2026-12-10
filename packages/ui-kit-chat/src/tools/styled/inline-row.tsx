import {Show, type JSX} from 'solid-js'
import {TruncatedText} from '@conciv/ui-kit-system'
import {StatusVisual} from '../primitives/status-visual.js'
import type {ToolStatus} from '../primitives/tool-status.js'
import type {EmbeddedCardHeader} from '../primitives/tool-row.js'
import {publishCardHeader, useEmbeddedCard} from './card-chrome.js'

const INLINE_ROW = 'color-muted text-chat-md py-0.5 flex gap-2 items-center'

export function InlineShell(props: {name: string; status: ToolStatus; children?: JSX.Element}): JSX.Element {
  const embedded = useEmbeddedCard()
  publishCardHeader((): EmbeddedCardHeader => ({title: props.name, status: props.status}))
  return (
    <div class={INLINE_ROW}>
      <Show when={!embedded()}>
        <StatusVisual status={props.status} form="icon" />
      </Show>
      <span class="flex gap-1.5 min-w-0 items-center">
        <Show when={!embedded()}>
          <span class="text-cap-box color-base font-chat-mono font-medium">{props.name}</span>
        </Show>
        {props.children}
      </span>
    </div>
  )
}

export function InlineRow(props: {label: string; status: ToolStatus; value: string}): JSX.Element {
  return (
    <InlineShell name={props.label} status={props.status}>
      <Show when={props.value}>
        <TruncatedText class="text-cap-box color-faint" text={props.value} />
      </Show>
    </InlineShell>
  )
}
