import {Match, Show, Switch, type JSX} from 'solid-js'
import ChevronRight from 'lucide-solid/icons/chevron-right'
import LoaderCircle from 'lucide-solid/icons/loader-circle'
import TriangleAlert from 'lucide-solid/icons/triangle-alert'
import type {TriggerEdge} from './geometry.js'

export const LOCKED_LABEL = 'Unauthorized. Authorize conciv'
const IDLE_LABEL = 'Show conciv launcher'
const WORKING_LABEL = 'Working…'
const NEEDS_YOU: Record<Intl.LDMLPluralRule, string> = {
  zero: 'need you',
  one: 'needs you',
  two: 'need you',
  few: 'need you',
  many: 'need you',
  other: 'need you',
}

export const EDGE_TAB_BUTTON =
  'group inline-flex items-center justify-center svg:block svg:shrink-0 cursor-pointer trans-press press-scale rounded-chat-surface-md bg-chat-accent text-chat-on-accent hover:bg-chat-accent-hi'
export const EDGE_TAB_RING = {own: 'focus-ring', onLabel: 'focus-visible:outline-none'}
const EDGE_CHEVRON: Record<TriggerEdge, string> = {
  left: 'size-3',
  top: 'size-3 rotate-90',
  right: 'size-3 rotate-180',
  bottom: 'size-3 -rotate-90',
}
const EDGE_SPINNER = 'size-3 anim-tool-spin'
const EDGE_COUNT =
  'inline-flex min-w-3.5 items-center justify-center rounded-chat-pill bg-chat-panel text-chat-accent pad-optical-1 font-chat text-chat-micro font-semibold tabular-nums'
const EDGE_COUNT_DIGITS = 'block text-cap-box'
const EDGE_LOCK_SHOWN = 'edge-lock-track edge-lock-shown'
const EDGE_LOCK_GONE = 'edge-lock-track edge-lock-gone'
const EDGE_LOCK_CELL = 'min-h-0 min-w-0 overflow-hidden'
const EDGE_LOCK_BADGE = 'flex size-4 items-center justify-center rounded-chat-pill bg-chat-panel text-chat-warn'
const EDGE_LOCK_GAP: Record<TriggerEdge, string> = {
  left: 'block pb-1',
  right: 'block pb-1',
  top: 'block pe-1',
  bottom: 'block pe-1',
}
const EDGE_LABEL =
  'absolute inset-y-0 flex w-max min-w-full items-center justify-center font-chat text-chat-sm rounded-chat-surface-md bg-chat-accent pointer-events-none pointer-fine:group-hover:bg-chat-accent-hi pointer-fine:group-hover:shadow-chat-lg group-focus-visible:shadow-chat-lg edge-label-ring'
const EDGE_LABEL_AT: Record<EdgeLabelGrowth, string> = {right: 'left-0', left: 'right-0'}
const EDGE_LABEL_GLYPH = 'icon-line flex shrink-0 items-center justify-center'
const EDGE_LABEL_CELL = 'min-w-0 overflow-hidden'
const EDGE_LABEL_PAD = 'block pad-optical-0 font-medium'
const EDGE_LABEL_TEXT = 'block text-cap-box whitespace-nowrap'

export type EdgeTabState = {locked: boolean; working: boolean; waiting: number}
export type EdgeLabelGrowth = 'left' | 'right'

type EdgeTabSignal = 'locked' | 'waiting' | 'working' | 'idle'

function edgeTabSignal(state: EdgeTabState): EdgeTabSignal {
  if (state.locked) return 'locked'
  if (state.waiting > 0) return 'waiting'
  return state.working ? 'working' : 'idle'
}

export function edgeTabName(state: EdgeTabState): string {
  if (state.locked) return LOCKED_LABEL
  const working = state.working ? ['working'] : []
  const waiting = state.waiting > 0 ? [`${state.waiting} waiting`] : []
  return [IDLE_LABEL, ...working, ...waiting].join(', ')
}

export function edgeTabSlides(state: EdgeTabState): boolean {
  const signal = edgeTabSignal(state)
  return signal === 'working' || signal === 'waiting'
}

function needsYou(count: number): string {
  return NEEDS_YOU[new Intl.PluralRules('en').select(count)]
}

function EdgeSignal(props: {edge: TriggerEdge; state: EdgeTabState}): JSX.Element {
  return (
    <Switch>
      <Match when={edgeTabSignal(props.state) === 'idle'}>
        <ChevronRight class={EDGE_CHEVRON[props.edge]} aria-hidden="true" />
      </Match>
      <Match when={edgeTabSignal(props.state) === 'working'}>
        <LoaderCircle class={EDGE_SPINNER} aria-hidden="true" />
      </Match>
      <Match when={edgeTabSignal(props.state) === 'waiting'}>
        <span class={EDGE_COUNT} data-part="count" aria-hidden="true">
          <span class={EDGE_COUNT_DIGITS}>{props.state.waiting}</span>
        </span>
      </Match>
    </Switch>
  )
}

export function EdgeTabFace(props: {edge: TriggerEdge; grows: EdgeLabelGrowth; state: EdgeTabState}): JSX.Element {
  const signal = () => edgeTabSignal(props.state)
  return (
    <>
      <span class={signal() === 'locked' ? EDGE_LOCK_SHOWN : EDGE_LOCK_GONE} aria-hidden="true">
        <span class={EDGE_LOCK_CELL}>
          <span class={EDGE_LOCK_GAP[props.edge]}>
            <span class={EDGE_LOCK_BADGE}>
              <TriangleAlert class="size-3" />
            </span>
          </span>
        </span>
      </span>
      <Show when={edgeTabSlides(props.state)} fallback={<EdgeSignal edge={props.edge} state={props.state} />}>
        <span class={`${EDGE_LABEL} ${EDGE_LABEL_AT[props.grows]}`} data-part="label" aria-hidden="true">
          <span class={EDGE_LABEL_GLYPH} data-part="signal">
            <EdgeSignal edge={props.edge} state={props.state} />
          </span>
          <span class="edge-label-motion">
            <span class={EDGE_LABEL_CELL}>
              <span class={EDGE_LABEL_PAD}>
                <span class={EDGE_LABEL_TEXT} data-part="text">
                  {signal() === 'waiting' ? needsYou(props.state.waiting) : WORKING_LABEL}
                </span>
              </span>
            </span>
          </span>
        </span>
      </Show>
    </>
  )
}
