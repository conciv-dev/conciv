import {Show, Suspense, createMemo, createSignal, type JSX} from 'solid-js'
import {createElementSize} from '@solid-primitives/resize-observer'
import {makeEventListener} from '@solid-primitives/event-listener'
import TriangleAlert from 'lucide-solid/icons/triangle-alert'
import ChevronRight from 'lucide-solid/icons/chevron-right'
import {Tooltip, TooltipIconButton} from '@conciv/ui-kit-system'
import {
  launcherPlacement,
  type DraggablePosition,
  type LauncherEdgeTab,
  type PanelFrame,
} from '../lib/draggable-position.js'
import type {TriggerCorner, TriggerEdge} from '../lib/draggable-physics.js'
import {Mascot, type EmitterRect} from '@conciv/mascot/solid'
import type {AttentionNotice} from '../app/attention.js'

function FabRobot(props: {
  open: () => boolean
  working: () => boolean
  avoid: () => EmitterRect | undefined
}): JSX.Element {
  return (
    <Mascot
      class="size-full"
      state={props.open() && !props.working() ? 'awake' : 'rest'}
      working={props.working()}
      follow={!props.open()}
    >
      <Mascot.Head />
      <Mascot.Antenna />
      <Mascot.Eyes class="conciv-rig-eyes" />
      <Mascot.Binary avoid={props.avoid()} />
    </Mascot>
  )
}

const FAB_BASE =
  'group fixed w-max h-13 p-0.75 rounded-chat-pill border border-chat-line bg-chat-panel text-chat-accent text-[1.375rem] cursor-pointer select-none touch-none pointer-events-auto shadow-chat-lg inline-flex items-center font-chat trans-lift anim-fab focus-ring active:[transform:translateY(0)_scale(0.94)]'
const FAB_LIFT =
  '[@media(hover:hover)_and_(pointer:fine)]:hover:[transform:translateY(-0.125rem)] [@media(hover:hover)_and_(pointer:fine)]:hover:shadow-chat-hover'
const FAB_BUSY = 'conciv-fab-busy absolute -inset-[0.1875rem] rounded-chat-pill pointer-events-none'
const FAB_ATTN = 'border-2 border-chat-accent anim-fab-ring'
const FAB_LOCK =
  'absolute -bottom-px size-5 inline-flex items-center justify-center text-chat-warn pointer-events-none [transition:transform_240ms_var(--chat-ease-expo)_120ms] [@media(hover:hover)_and_(pointer:fine)]:group-hover:[transition:transform_240ms_var(--chat-ease-expo)] group-focus-visible:[transition:transform_240ms_var(--chat-ease-expo)] [@media(hover:none)]:[transition:transform_240ms_var(--chat-ease-expo)]'
const FAB_LOCK_TOWARD_END =
  'left-8 [@media(hover:hover)_and_(pointer:fine)]:group-hover:[transform:translate(1.0625rem,-1rem)] group-focus-visible:[transform:translate(1.0625rem,-1rem)] [@media(hover:none)]:[transform:translate(1.0625rem,-1rem)]'
const FAB_LOCK_TOWARD_START =
  '-left-0.5 [@media(hover:hover)_and_(pointer:fine)]:group-hover:[transform:translate(0.6875rem,-1rem)] group-focus-visible:[transform:translate(0.6875rem,-1rem)] [@media(hover:none)]:[transform:translate(0.6875rem,-1rem)]'
const FAB_LOCK_CHROME =
  'absolute inset-0 rounded-chat-pill border border-chat-line bg-chat-panel [transition:opacity_120ms_var(--chat-ease)_120ms] [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-0 group-focus-visible:opacity-0 [@media(hover:none)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:[transition:opacity_120ms_var(--chat-ease)] group-focus-visible:[transition:opacity_120ms_var(--chat-ease)] [@media(hover:none)]:[transition:opacity_120ms_var(--chat-ease)]'
const FAB_LOCK_ICON =
  'relative size-4 [transform:scale(0.75)] [transition:transform_240ms_var(--chat-ease-expo)_120ms] [@media(hover:hover)_and_(pointer:fine)]:group-hover:[transition:transform_240ms_var(--chat-ease-expo)] group-focus-visible:[transition:transform_240ms_var(--chat-ease-expo)] [@media(hover:none)]:[transition:transform_240ms_var(--chat-ease-expo)] [@media(hover:hover)_and_(pointer:fine)]:group-hover:[transform:none] group-focus-visible:[transform:none] [@media(hover:none)]:[transform:none]'
const FAB_UNAUTHORIZED_TRACK =
  'grid grid-cols-[0fr] [transition:grid-template-columns_240ms_var(--chat-ease-expo)_120ms] [@media(hover:hover)_and_(pointer:fine)]:group-hover:[transition:grid-template-columns_240ms_var(--chat-ease-expo)] group-focus-visible:[transition:grid-template-columns_240ms_var(--chat-ease-expo)] [@media(hover:none)]:[transition:grid-template-columns_240ms_var(--chat-ease-expo)] [@media(hover:hover)_and_(pointer:fine)]:group-hover:grid-cols-[1fr] group-focus-visible:grid-cols-[1fr] [@media(hover:none)]:grid-cols-[1fr]'
const FAB_UNAUTHORIZED =
  'min-w-0 overflow-hidden invisible opacity-0 [transition:opacity_120ms_var(--chat-ease),visibility_0s_linear_120ms] [@media(hover:hover)_and_(pointer:fine)]:group-hover:visible group-focus-visible:visible [@media(hover:none)]:visible [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 group-focus-visible:opacity-100 [@media(hover:none)]:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-hover:[transition:opacity_200ms_var(--chat-ease)_120ms,visibility_0s] group-focus-visible:[transition:opacity_200ms_var(--chat-ease)_120ms,visibility_0s] [@media(hover:none)]:[transition:opacity_200ms_var(--chat-ease)_120ms,visibility_0s]'
const FAB_LABEL = 'block text-cap-box w-max max-w-64 truncate text-sm leading-5 font-medium whitespace-nowrap'
const FAB_UNAUTHORIZED_TOWARD_END = 'ps-6.5 pe-2 text-chat-warn'
const FAB_UNAUTHORIZED_TOWARD_START = 'ps-7.5 pe-1 text-chat-warn'
const FAB_NOTICE_TOWARD_END = 'ps-2 pe-3 text-chat-text-hi'
const FAB_NOTICE_TOWARD_START = 'ps-3 pe-2 text-chat-text-hi'
const FAB_DRAGGING = 'transition-none z-[2147483647] cursor-grabbing'
const FAB_PREVIEWING = 'opacity-0 pointer-events-none'
const FAB_DOCKED = 'invisible'
const HOT_CORNER =
  'fixed size-28 pointer-events-none z-[2147483646] border-chat-accent bg-chat-accent opacity-32 [transition:opacity_150ms_var(--chat-ease)] starting:opacity-0 motion-reduce:transition-none'
const HOT_CORNER_AT: Record<TriggerCorner, string> = {
  'top-left': 'top-0 left-0 rounded-br-full border-b-2 border-r-2',
  'top-right': 'top-0 right-0 rounded-bl-full border-b-2 border-l-2',
  'bottom-left': 'bottom-0 left-0 rounded-tr-full border-t-2 border-r-2',
  'bottom-right': 'bottom-0 right-0 rounded-tl-full border-t-2 border-l-2',
}
const EDGE_TAB = "fixed z-[2147483647] shadow-chat-lg before:content-[''] before:absolute"
const EDGE_TAB_AT: Record<TriggerEdge, string> = {
  left: 'left-0 w-4.5 h-11 rounded-l-none before:inset-y-0 before:left-0 before:w-11',
  right: 'right-0 w-4.5 h-11 rounded-r-none before:inset-y-0 before:right-0 before:w-11',
  top: 'top-0 w-11 h-4.5 rounded-t-none before:inset-x-0 before:top-0 before:h-11',
  bottom: 'bottom-0 w-11 h-4.5 rounded-b-none before:inset-x-0 before:bottom-0 before:h-11',
}
const EDGE_TAB_PREVIEW = 'opacity-60 pointer-events-none'
const EDGE_TAB_LIVE = 'pointer-events-auto'
const EDGE_CHEVRON: Record<TriggerEdge, string> = {
  left: 'size-3',
  top: 'size-3 rotate-90',
  right: 'size-3 rotate-180',
  bottom: 'size-3 -rotate-90',
}
const EDGE_TOOLTIP_SIDE: Record<TriggerEdge, TriggerEdge> = {
  left: 'right',
  right: 'left',
  top: 'bottom',
  bottom: 'top',
}

function fabClass(fab: DraggablePosition, towardStart: boolean): string {
  const direction = towardStart ? ' flex-row-reverse' : ''
  const dragging = fab.dragging() ? ` ${FAB_DRAGGING}` : ''
  const previewing = fab.previewing() ? ` ${FAB_PREVIEWING}` : ''
  const docked = fab.docked() ? ` ${FAB_DOCKED}` : ''
  return `${FAB_BASE}${direction} ${FAB_LIFT}${dragging}${previewing}${docked}`
}

function tooltipPlacement(position: TriggerCorner): 'left' | 'right' {
  return position.endsWith('-left') ? 'right' : 'left'
}

function activateOnClick(button: HTMLElement, activate: () => void): void {
  const view = button.ownerDocument.defaultView
  if (view === null) return
  makeEventListener(
    view,
    'click',
    (event) => {
      if (event.composedPath().includes(button)) activate()
    },
    {capture: true},
  )
}

function edgeTabStyle(tab: LauncherEdgeTab): JSX.CSSProperties {
  return tab.edge === 'left' || tab.edge === 'right' ? {top: tab.along} : {left: tab.along}
}

function EdgeTab(props: {tab: LauncherEdgeTab; suppressed: () => '' | undefined; onRestore: () => void}): JSX.Element {
  return (
    <TooltipIconButton
      tooltip="Show conciv launcher"
      variant="solid"
      side={EDGE_TOOLTIP_SIDE[props.tab.edge]}
      class={`${EDGE_TAB} ${EDGE_TAB_AT[props.tab.edge]} ${props.tab.preview ? EDGE_TAB_PREVIEW : EDGE_TAB_LIVE}`}
      style={edgeTabStyle(props.tab)}
      aria-hidden={props.tab.preview || props.suppressed() !== undefined ? true : undefined}
      tabIndex={props.tab.preview ? -1 : undefined}
      data-conciv-fab
      data-conciv-suppressed={props.suppressed()}
      inert={props.suppressed() !== undefined}
      ref={(element: HTMLButtonElement) =>
        activateOnClick(element, () => {
          if (!props.tab.preview) props.onRestore()
        })
      }
    >
      <ChevronRight class={EDGE_CHEVRON[props.tab.edge]} aria-hidden="true" />
    </TooltipIconButton>
  )
}

const UNAUTHORIZED_BADGE = 'Unauthorized'
const FAB_ROBOT = 'conciv-fab-rig relative inline-flex'
const FAB_COUNT =
  'absolute -top-1 -end-1 min-w-4.5 pad-optical-2 inline-flex items-center justify-center rounded-chat-pill bg-chat-accent text-chat-on-accent text-chat-micro font-semibold tabular-nums ring-2 ring-chat-panel pointer-events-none anim-pop'

function waitingSummary(notices: readonly AttentionNotice[]): string | null {
  const latest = notices.at(-1)
  if (!latest) return null
  if (notices.length === 1) return latest.title
  return `${notices.length} things wait for you, latest: ${latest.title}`
}

function labelSpacing(locked: boolean, towardStart: boolean): string {
  if (locked) return towardStart ? FAB_UNAUTHORIZED_TOWARD_START : FAB_UNAUTHORIZED_TOWARD_END
  return towardStart ? FAB_NOTICE_TOWARD_START : FAB_NOTICE_TOWARD_END
}

function fabLabel(open: boolean, badge: string | null): string {
  if (badge === UNAUTHORIZED_BADGE) return 'Unauthorized. Authorize conciv'
  const action = open ? 'Minimize conciv chat' : 'Open conciv chat'
  return badge === null ? action : `${action}, ${badge}`
}

export function ShellFab(props: {
  ref: (el: HTMLButtonElement) => void
  open: () => boolean
  working: () => boolean
  avoid: () => PanelFrame | undefined
  suppressed: () => '' | undefined
  fab: DraggablePosition
  locked: () => boolean
  waiting: () => readonly AttentionNotice[]
  onToggle: () => void
}): JSX.Element {
  let launcher: HTMLButtonElement | undefined
  const [label, setLabel] = createSignal<HTMLSpanElement>()
  const labelSize = createElementSize(label)
  const waitingLabel = createMemo(() => waitingSummary(props.waiting()))
  const badge = createMemo(() => (props.locked() ? UNAUTHORIZED_BADGE : waitingLabel()))
  const attending = () => props.working() || (!props.locked() && waitingLabel() !== null)
  const towardStart = createMemo(
    () => badge() !== null && labelSize.width !== null && props.fab.growsTowardStart(labelSize.width),
  )
  const restore = () => {
    props.fab.restore()
    launcher?.focus()
  }
  return (
    <>
      <Show when={props.fab.hotCorner()}>
        {(corner) => <div class={`${HOT_CORNER} ${HOT_CORNER_AT[corner()]}`} aria-hidden="true" />}
      </Show>
      <Show when={props.fab.edgeTab()}>
        {(tab) => <EdgeTab tab={tab()} suppressed={props.suppressed} onRestore={restore} />}
      </Show>
      <Tooltip.Root
        disabled={badge() !== null}
        positioning={{strategy: 'fixed', placement: tooltipPlacement(props.fab.position()), gutter: 8}}
      >
        <Tooltip.Trigger
          type="button"
          ref={(element) => {
            launcher = element
            props.ref(element)
            activateOnClick(element, () => {
              if (!props.fab.consumeClick()) props.onToggle()
            })
          }}
          class={fabClass(props.fab, towardStart())}
          data-conciv-fab
          data-conciv-suppressed={props.suppressed()}
          inert={props.suppressed() !== undefined}
          aria-hidden={props.suppressed() === undefined ? undefined : true}
          style={launcherPlacement(props.fab.anchor(), towardStart())}
          aria-label={fabLabel(props.open(), badge())}
          aria-busy={props.working()}
          aria-haspopup={props.locked() ? 'dialog' : undefined}
          aria-expanded={props.locked() ? undefined : props.open()}
          aria-controls={props.locked() ? undefined : 'conciv-chat-panel'}
          onPointerDown={(event) => props.fab.onPointerDown(event)}
          onKeyDown={(event) => props.fab.onKeyDown(event)}
        >
          <Suspense>
            <Show when={attending()}>
              <span class={props.open() ? FAB_BUSY : `${FAB_BUSY} ${FAB_ATTN}`} aria-hidden="true" />
            </Show>
          </Suspense>
          <span class={FAB_ROBOT}>
            <FabRobot open={props.open} working={props.working} avoid={props.avoid} />
            <Show when={!props.locked() && props.waiting().length > 0}>
              <span class={FAB_COUNT} aria-hidden="true">
                <span class="block text-cap-box">{props.waiting().length}</span>
              </span>
            </Show>
          </span>
          <Show when={badge()}>
            {(text) => (
              <>
                <span class={FAB_UNAUTHORIZED_TRACK}>
                  <span class={FAB_UNAUTHORIZED}>
                    <span ref={setLabel} class={`${FAB_LABEL} ${labelSpacing(props.locked(), towardStart())}`}>
                      {text()}
                    </span>
                  </span>
                </span>
                <Show when={props.locked()}>
                  <span
                    class={`${FAB_LOCK} ${towardStart() ? FAB_LOCK_TOWARD_START : FAB_LOCK_TOWARD_END}`}
                    aria-hidden="true"
                  >
                    <span class={FAB_LOCK_CHROME} />
                    <TriangleAlert class={FAB_LOCK_ICON} />
                  </span>
                </Show>
              </>
            )}
          </Show>
        </Tooltip.Trigger>
        <Tooltip.Positioner>
          <Tooltip.Content>{fabLabel(props.open(), null)}</Tooltip.Content>
        </Tooltip.Positioner>
      </Tooltip.Root>
    </>
  )
}
