import {createMemo, createUniqueId, For, Match, on, onMount, Show, Switch, type JSX} from 'solid-js'
import {createElementSize} from '@solid-primitives/resize-observer'
import type {InternalUi} from '@internal/frontend-app-api'
import {DataList} from './data-list.js'
import {plural} from './format.js'
import {Count, Duration} from './numbers.js'

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'running'

export const MONO_VALUE = 'font-mono min-w-0 truncate'
export const STATUS_CELL = 'inline-flex gap-1.5 items-center'

const EXACT = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'medium'})

export function formatExact(time: number | string): string {
  return EXACT.format(new Date(time))
}

export function Moment(props: {ui: InternalUi; value: number | string}): JSX.Element {
  return (
    <props.ui.Tooltip value={formatExact(props.value)}>
      <props.ui.RelativeTime value={new Date(props.value)} />
    </props.ui.Tooltip>
  )
}

export type StatusPart =
  | string
  | {readonly prefix?: string; readonly moment: number | string}
  | {readonly duration: number}
  | {readonly prefix: string; readonly count: number; readonly one: string; readonly other: string}

function readMoment(part: StatusPart) {
  return typeof part === 'object' && 'moment' in part ? part : undefined
}

function readDuration(part: StatusPart) {
  return typeof part === 'object' && 'duration' in part ? part : undefined
}

function readCount(part: StatusPart) {
  return typeof part === 'object' && 'count' in part ? part : undefined
}

function StatusText(props: {ui: InternalUi; part: StatusPart}): JSX.Element {
  return (
    <Switch fallback={typeof props.part === 'string' ? props.part : ''}>
      <Match when={readMoment(props.part)}>
        {(part) => (
          <>
            <Show when={part().prefix}>{(prefix) => `${prefix()} `}</Show>
            <Moment ui={props.ui} value={part().moment} />
          </>
        )}
      </Match>
      <Match when={readDuration(props.part)}>{(part) => <Duration ui={props.ui} value={part().duration} />}</Match>
      <Match when={readCount(props.part)}>
        {(part) => (
          <>
            {part().prefix} <Count ui={props.ui} value={part().count} />{' '}
            {plural(part().count, part().one, part().other)}
          </>
        )}
      </Match>
    </Switch>
  )
}

type DetailsProps = {
  readonly ui: InternalUi
  readonly tone: Tone
  readonly status: readonly StatusPart[]
  readonly title: string
  readonly focusTitle: boolean
  readonly action?: JSX.Element
  readonly facts: JSX.Element
  readonly children?: JSX.Element
}

function Title(props: {ui: InternalUi; text: string; focus: boolean}): JSX.Element {
  let heading: HTMLHeadingElement | undefined
  const size = createElementSize(() => heading)
  const clamped = createMemo(
    on(
      [() => size.height, () => props.text],
      () => heading !== undefined && heading.scrollHeight > heading.clientHeight + 1,
    ),
  )
  onMount(() => {
    if (props.focus) heading?.focus()
  })
  return (
    <h3
      ref={(node) => {
        heading = node
      }}
      tabIndex={-1}
      data-autofocus
      class="text-base color-base font-medium outline-none min-w-0 break-anywhere line-clamp-3"
    >
      <Show when={clamped()} fallback={props.text}>
        <props.ui.Tooltip value={props.text}>{props.text}</props.ui.Tooltip>
      </Show>
    </h3>
  )
}

export function Details(props: DetailsProps): JSX.Element {
  return (
    <div class="flex flex-col gap-4 min-w-0">
      <div class="flex flex-col gap-1.5 min-w-0">
        <p class="text-xs color-muted flex flex-wrap gap-x-1.5 gap-y-0.5 min-w-0 items-center">
          <props.ui.StatusDot tone={props.tone} />
          <For each={props.status}>
            {(part, index) => (
              <>
                <Show when={index() > 0}>
                  <span aria-hidden="true">·</span>
                </Show>
                <span class="tabular-nums">
                  <StatusText ui={props.ui} part={part} />
                </span>
              </>
            )}
          </For>
        </p>
        <div class="flex gap-3 min-w-0 items-start">
          <div class="flex-1 min-w-0">
            <Title ui={props.ui} text={props.title} focus={props.focusTitle} />
          </div>
          <Show when={props.action}>{(action) => <div class="shrink-0">{action()}</div>}</Show>
        </div>
      </div>
      <DataList.Root>{props.facts}</DataList.Root>
      {props.children}
    </div>
  )
}

export function Fact(props: {label: string; children: JSX.Element}): JSX.Element {
  return (
    <DataList.Item>
      <DataList.ItemLabel>{props.label}</DataList.ItemLabel>
      <DataList.ItemValue>{props.children}</DataList.ItemValue>
    </DataList.Item>
  )
}

export function IdFact(props: {ui: InternalUi; label: string; id: string}): JSX.Element {
  return (
    <Fact label={props.label}>
      <span class={MONO_VALUE}>{props.id}</span>
      <span class="opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
        <props.ui.CopyButton text={props.id} label={`Copy ${props.label.toLowerCase()}`} />
      </span>
    </Fact>
  )
}

export function LinkFact(props: {ui: InternalUi; label: string; text: string; onOpen: () => void}): JSX.Element {
  return (
    <Fact label={props.label}>
      <button
        type="button"
        class="color-primary rounded-xs flex gap-1 max-w-full min-h-7 min-w-0 cursor-pointer items-center focus-visible:outline-focus hover:underline"
        onClick={() => props.onOpen()}
      >
        <span class="min-w-0 truncate">{props.text}</span>
        <span aria-hidden="true" class="color-faint">
          ›
        </span>
      </button>
    </Fact>
  )
}

export function DetailsSection(props: {title: string; action?: JSX.Element; children: JSX.Element}): JSX.Element {
  const id = createUniqueId()
  return (
    <section aria-labelledby={id} class="flex flex-col gap-2 min-w-0">
      <div class="flex gap-2 min-h-7 items-center justify-between">
        <h4 id={id} class="text-xs color-base font-medium">
          {props.title}
        </h4>
        {props.action}
      </div>
      {props.children}
    </section>
  )
}
