import {Match, Show, Switch, type JSX} from 'solid-js'
import ChevronRight from 'lucide-solid/icons/chevron-right'
import LoaderCircle from 'lucide-solid/icons/loader-circle'
import TriangleAlert from 'lucide-solid/icons/triangle-alert'
import {isSideEdge, type SideEdge, type TriggerEdge} from './geometry.js'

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
const EDGE_COUNT = 'block text-cap-box font-chat text-chat-sm font-semibold tabular-nums'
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
  'absolute inset-y-0 flex w-max items-center rounded-chat-surface-md bg-chat-accent pointer-events-none pointer-fine:group-hover:bg-chat-accent-hi pointer-fine:group-hover:shadow-chat-lg group-focus-visible:shadow-chat-lg edge-label-ring'
const EDGE_LABEL_AT: Record<SideEdge, string> = {left: 'left-0', right: 'right-0'}
const EDGE_LABEL_GLYPH = 'flex w-4.5 shrink-0 items-center justify-center'
const EDGE_LABEL_CELL = 'min-w-0 overflow-hidden'
const EDGE_LABEL_TEXT = 'block text-cap-box whitespace-nowrap pe-2.5 font-chat text-chat-sm font-medium'

export type EdgeTabState = {locked: boolean; working: boolean; waiting: number}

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

export function edgeTabSlides(options: {edge: TriggerEdge; state: EdgeTabState}): boolean {
  const signal = edgeTabSignal(options.state)
  return isSideEdge(options.edge) && (signal === 'working' || signal === 'waiting')
}

function needsYou(count: number): string {
  return NEEDS_YOU[new Intl.PluralRules('en').select(count)]
}

function EdgeSignal(props: {edge: TriggerEdge; state: EdgeTabState}): JSX.Element {
  return (
    <Switch fallback={<ChevronRight class={EDGE_CHEVRON[props.edge]} aria-hidden="true" />}>
      <Match when={edgeTabSignal(props.state) === 'working'}>
        <LoaderCircle class={EDGE_SPINNER} aria-hidden="true" />
      </Match>
      <Match when={edgeTabSignal(props.state) === 'waiting'}>
        <span class={EDGE_COUNT} aria-hidden="true">
          {props.state.waiting}
        </span>
      </Match>
    </Switch>
  )
}

export function EdgeTabFace(props: {edge: TriggerEdge; state: EdgeTabState}): JSX.Element {
  const signal = () => edgeTabSignal(props.state)
  const side = (): SideEdge | null => (isSideEdge(props.edge) ? props.edge : null)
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
      <Show
        when={edgeTabSlides({edge: props.edge, state: props.state}) && side()}
        fallback={<EdgeSignal edge={props.edge} state={props.state} />}
      >
        {(at) => (
          <span class={`${EDGE_LABEL} ${EDGE_LABEL_AT[at()]}`} aria-hidden="true">
            <span class={EDGE_LABEL_GLYPH}>
              <EdgeSignal edge={props.edge} state={props.state} />
            </span>
            <span class="edge-label-motion">
              <span class={EDGE_LABEL_CELL}>
                <span class={EDGE_LABEL_TEXT}>
                  {signal() === 'waiting' ? needsYou(props.state.waiting) : WORKING_LABEL}
                </span>
              </span>
            </span>
          </span>
        )}
      </Show>
    </>
  )
}
