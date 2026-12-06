import {Show, type JSX} from 'solid-js'
import type {InternalUi} from '@internal/frontend-app-api'
import {COST_FLOOR, costOptions, durationOptions} from './format.js'

type NumberProps = {readonly ui: InternalUi; readonly value: number | null | undefined}

export function Blank(): JSX.Element {
  return (
    <span class="text-chat-text-3">
      <span aria-hidden="true">–</span>
      <span class="sr-only">None</span>
    </span>
  )
}

function Known(props: {value: number | null | undefined; children: (value: () => number) => JSX.Element}): JSX.Element {
  return (
    <Show when={props.value !== null && props.value !== undefined} fallback={<Blank />}>
      {props.children(() => props.value ?? 0)}
    </Show>
  )
}

export function Duration(props: NumberProps): JSX.Element {
  return <Known value={props.value}>{(ms) => <props.ui.FormatNumber {...durationOptions(ms())} />}</Known>
}

export function Cost(props: NumberProps): JSX.Element {
  return (
    <Known value={props.value}>
      {(usd) => (
        <Show when={usd() > 0 && usd() < COST_FLOOR} fallback={<props.ui.FormatNumber {...costOptions(usd())} />}>
          {'<'}
          <props.ui.FormatNumber {...costOptions(COST_FLOOR)} />
        </Show>
      )}
    </Known>
  )
}

export function Count(props: NumberProps): JSX.Element {
  return <Known value={props.value}>{(count) => <props.ui.FormatNumber value={count()} />}</Known>
}
