import {createMemo, For, type JSX} from 'solid-js'
import {createIsMounted} from '@solid-primitives/lifecycle'
import {ClipboardCopyButton} from '../clipboard-copy-button.js'
import {
  colorGroups,
  durationRows,
  easeRows,
  fontRows,
  fontSizeRows,
  radiusRows,
  shadowRows,
  type TokenRow,
} from './query.js'

type TableProps = {
  rows: TokenRow[]
  property: string
  caption?: string
  sampleClass: string
  sampleText?: string
}

const CELL = 'py-2 pr-3 border-t border-base align-middle'

function TokenRowView(props: {row: TokenRow; property: string; sampleClass: string; sampleText?: string}) {
  let sample: HTMLElement | undefined
  const mounted = createIsMounted()
  const live = createMemo(() =>
    mounted() && sample ? getComputedStyle(sample).getPropertyValue(props.property) : props.row.value,
  )
  const style = (): JSX.CSSProperties => ({[props.property]: props.row.value})
  return (
    <tr class="group">
      <td class={CELL}>
        <div ref={(element) => (sample = element)} class={props.sampleClass} style={style()} aria-hidden="true">
          {props.sampleText}
        </div>
      </td>
      <td class={`${CELL} color-base font-chat-mono`}>{props.row.name}</td>
      <td class={`${CELL} color-muted font-chat-mono break-all`}>{live()}</td>
      <td class={`${CELL} color-muted`}>{props.row.description}</td>
      <td class={CELL}>
        <ClipboardCopyButton
          text={props.row.name}
          tooltips={{idle: `Copy ${props.row.name}`, copied: `Copied ${props.row.name}`}}
        />
      </td>
    </tr>
  )
}

function TokenTable(props: TableProps) {
  return (
    <table class="text-chat-sm color-base text-left w-full border-collapse">
      {props.caption && <caption class="color-base font-chat-mono py-2 text-left">{props.caption}</caption>}
      <thead>
        <tr class="color-muted">
          <th scope="col" class="font-medium py-2 pr-3">
            Sample
          </th>
          <th scope="col" class="font-medium py-2 pr-3">
            Class
          </th>
          <th scope="col" class="font-medium py-2 pr-3">
            Value
          </th>
          <th scope="col" class="font-medium py-2 pr-3">
            For
          </th>
          <th scope="col" class="font-medium py-2 pr-3">
            <span class="sr-only">Copy</span>
          </th>
        </tr>
      </thead>
      <tbody>
        <For each={props.rows}>
          {(row) => (
            <TokenRowView
              row={row}
              property={props.property}
              sampleClass={props.sampleClass}
              sampleText={props.sampleText}
            />
          )}
        </For>
      </tbody>
    </table>
  )
}

export function Colors() {
  return (
    <div class="flex flex-col gap-6">
      <For each={colorGroups}>
        {(group) => (
          <TokenTable
            rows={group.rows}
            caption={`${group.utility}-*`}
            property="background-color"
            sampleClass="size-6 rounded-chat-sm border border-base"
          />
        )}
      </For>
    </div>
  )
}

export function Radius() {
  return <TokenTable rows={radiusRows} property="border-radius" sampleClass="size-8 bg-active border border-strong" />
}

export function Shadows() {
  return <TokenTable rows={shadowRows} property="box-shadow" sampleClass="w-16 h-8 rounded-chat-sm bg-base" />
}

export function Fonts() {
  return <TokenTable rows={fontRows} property="font-family" sampleClass="text-chat-xl color-base" sampleText="Ag" />
}

export function FontSizes() {
  return <TokenTable rows={fontSizeRows} property="font-size" sampleClass="color-base" sampleText="Ag" />
}

export function Easing() {
  return (
    <TokenTable
      rows={easeRows}
      property="transition-timing-function"
      sampleClass="size-3 rounded-full bg-primary transition-transform duration-chat-slow group-hover:translate-x-12"
    />
  )
}

export function Durations() {
  return <TokenTable rows={durationRows} property="transition-delay" sampleClass="size-0" />
}
