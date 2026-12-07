import {Show, Suspense, createMemo, untrack, type JSX} from 'solid-js'
import TriangleAlert from 'lucide-solid/icons/triangle-alert'
import {Tooltip} from '@conciv/ui-kit-system'
import type {LayerStack} from '@internal/frontend-app-api/lib/layers'
import {Mascot, type EmitterRect} from '@conciv/mascot/solid'
import type {AttentionNotice} from '../app/attention.js'
import {DraggableLauncher, activateOnClick, type LauncherDrag} from './launcher/drag.js'
import {LOCKED_LABEL} from './launcher/edge-tab.js'
import type {LauncherLayout} from './launcher/layout.js'
import type {Kept} from './launcher/kept.js'
import type {LauncherDock, Spot} from './launcher/spot.js'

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
  'group relative w-max h-13 p-0.75 rounded-chat-pill border border-chat-line bg-chat-panel text-chat-accent text-chat-xl leading-inherit cursor-pointer select-none touch-none pointer-events-auto shadow-chat-lg inline-flex items-center font-chat trans-lift anim-fab focus-ring fab-press'
const FAB_LIFT = 'fab-lift'
const FAB_BUSY = 'conciv-fab-busy absolute -inset-0.75 rounded-chat-pill pointer-events-none'
const FAB_ATTN = 'border-2 border-chat-accent anim-fab-ring'
const FAB_LOCK =
  'absolute -bottom-px size-5 inline-flex items-center justify-center text-chat-warn pointer-events-none fab-lock-motion'
const FAB_LOCK_TOWARD_END = 'left-8 fab-lock-shift-end'
const FAB_LOCK_TOWARD_START = '-left-0.5 fab-lock-shift-start'
const FAB_LOCK_CHROME =
  'absolute inset-0 rounded-chat-pill border border-chat-line bg-chat-panel fab-lock-chrome-motion'
const FAB_LOCK_ICON = 'relative size-4 fab-lock-icon-motion'
const FAB_UNAUTHORIZED_TRACK = 'grid fab-unauthorized-track-motion'
const FAB_UNAUTHORIZED = 'min-w-0 overflow-hidden fab-unauthorized-motion'
const FAB_LABEL = 'block text-cap-box w-max max-w-64 truncate text-sm leading-5 font-medium whitespace-nowrap'
const FAB_UNAUTHORIZED_TOWARD_END = 'ps-6.5 pe-2 text-chat-warn'
const FAB_UNAUTHORIZED_TOWARD_START = 'ps-7.5 pe-1 text-chat-warn'
const FAB_NOTICE_TOWARD_END = 'ps-2 pe-3 text-chat-text-hi'
const FAB_NOTICE_TOWARD_START = 'ps-3 pe-2 text-chat-text-hi'
const FAB_FOOT = '!shadow-none !border-transparent !bg-transparent'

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
  if (badge === UNAUTHORIZED_BADGE) return LOCKED_LABEL
  const action = open ? 'Minimize conciv chat' : 'Open conciv chat'
  return badge === null ? action : `${action}, ${badge}`
}

function footPlacement(footer: boolean, rightHalf: boolean): 'top-start' | 'left' | 'right' {
  if (footer) return 'top-start'
  return rightHalf ? 'left' : 'right'
}

function fabClass(options: {towardStart: boolean; footer: boolean}): string {
  const direction = options.towardStart ? ' flex-row-reverse' : ''
  const foot = options.footer ? ` ${FAB_FOOT}` : ''
  return `${FAB_BASE}${direction} ${FAB_LIFT}${foot}`
}

export function ShellFab(props: {
  ref: (el: HTMLButtonElement) => void
  tabRef: (el: HTMLButtonElement) => void
  placeRef: (el: HTMLElement) => void
  open: () => boolean
  working: () => boolean
  avoid: () => EmitterRect | undefined
  suppressed: () => '' | undefined
  locked: () => boolean
  waiting: () => readonly AttentionNotice[]
  onToggle: () => void
  layout: LauncherLayout
  dock: LauncherDock
  drag: LauncherDrag
  spot: Kept<Spot>
  seed: Spot
  magnetic: Kept<boolean>
  layers: LayerStack
}): JSX.Element {
  const launcher: {element: HTMLButtonElement | undefined} = {element: undefined}
  const waitingLabel = createMemo(() => waitingSummary(props.waiting()))
  const liveBadge = (): string | null => (props.locked() ? UNAUTHORIZED_BADGE : waitingLabel())
  const badge = createMemo<string | null>((shown) => (props.layout.held() ? shown : liveBadge()), untrack(liveBadge))
  const attending = () => props.working() || (!props.locked() && waitingLabel() !== null)
  const rightHalf = createMemo(() => {
    const box = props.layout.launcher()
    return box !== null && box.left + box.width / 2 >= props.layout.viewport().width / 2
  })
  return (
    <DraggableLauncher
      layout={props.layout}
      dock={props.dock}
      drag={props.drag}
      spot={props.spot}
      seed={props.seed}
      magnetic={props.magnetic}
      open={props.open}
      layers={props.layers}
      suppressed={props.suppressed}
      locked={props.locked}
      working={props.working}
      waiting={() => props.waiting().length}
      togglePanel={props.onToggle}
      onRestore={() => launcher.element?.focus()}
      tabRef={props.tabRef}
      placeRef={props.placeRef}
    >
      {(place) => {
        const towardStart = () => badge() !== null && rightHalf() && !place.footer()
        return (
          <Tooltip.Root
            disabled={badge() !== null}
            positioning={{strategy: 'fixed', placement: footPlacement(place.footer(), rightHalf()), gutter: 8}}
          >
            <Tooltip.Trigger
              type="button"
              ref={(element) => {
                launcher.element = element
                props.ref(element)
                activateOnClick(element, () => {
                  if (!place.consumeClick()) props.onToggle()
                })
              }}
              class={fabClass({towardStart: towardStart(), footer: place.footer()})}
              data-conciv-fab
              data-conciv-suppressed={props.suppressed()}
              inert={props.suppressed() !== undefined}
              aria-hidden={props.suppressed() === undefined ? undefined : true}
              aria-label={fabLabel(props.open(), badge())}
              aria-busy={props.working()}
              aria-haspopup={props.locked() ? 'dialog' : undefined}
              aria-expanded={props.locked() ? undefined : props.open()}
              aria-controls={props.locked() ? undefined : 'conciv-chat-panel'}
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
                        <span class={`${FAB_LABEL} ${labelSpacing(props.locked(), towardStart())}`}>{text()}</span>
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
        )
      }}
    </DraggableLauncher>
  )
}
