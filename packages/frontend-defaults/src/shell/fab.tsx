import {Show, Suspense, createMemo, createUniqueId, untrack, type Accessor, type JSX} from 'solid-js'
import TriangleAlert from 'lucide-solid/icons/triangle-alert'
import {Tooltip} from '@conciv/ui-kit-system'
import {Mascot, type EmitterRect} from '@conciv/mascot/solid'
import type {AttentionNotice} from '../app/attention.js'
import {DraggableLauncher, activateOnClick} from './launcher/drag.js'
import {LOCKED_LABEL} from './launcher/edge-tab.js'
import type {LauncherLayout} from './launcher/layout.js'
import type {Boxes} from './launcher/boxes.js'
import type {Band} from './panel/band.js'
import type {PlaceApi} from './launcher/place/place.types.js'
import type {DockHost} from './panel/dock.js'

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

const FAB_HOVER_LIFT = '[@media(hover:hover)_and_(pointer:fine)]:hover:[transform:translateY(-0.125rem)]'
const FAB_LOCK_SLIDE =
  '[transition:transform_240ms_var(--chat-ease-expo)_120ms] [@media(hover:hover)_and_(pointer:fine)]:group-hover:[transition:transform_240ms_var(--chat-ease-expo)] group-focus-visible:[transition:transform_240ms_var(--chat-ease-expo)] touch:[transition:transform_240ms_var(--chat-ease-expo)]'

const FAB_BASE =
  'group relative w-max h-13 p-0.75 rounded-pill border color-primary text-xl leading-inherit cursor-pointer select-none touch-none pointer-events-auto inline-flex items-center font-sans [transition:transform_140ms_var(--chat-ease),box-shadow_140ms_var(--chat-ease)] animate-chat-zoom-in animate-duration-360 animate-ease-expo motion-reduce:animate-none focus-ring active:[transform:translateY(0)_scale(0.94)]'
const FAB_RAISED = `border-base bg-base shadow-lg ${FAB_HOVER_LIFT} [@media(hover:hover)_and_(pointer:fine)]:hover:[box-shadow:var(--chat-shadow-hover)]`
const FAB_BUSY = 'conciv-fab-busy absolute -inset-0.75 rounded-pill pointer-events-none'
const FAB_ATTN = 'border-2 border-primary anim-fab-ring'
const FAB_LOCK = `absolute -bottom-px size-5 inline-flex items-center justify-center color-warning pointer-events-none ${FAB_LOCK_SLIDE}`
const FAB_LOCK_TOWARD_END =
  'left-8 [@media(hover:hover)_and_(pointer:fine)]:group-hover:[transform:translate(1.0625rem,-1rem)] group-focus-visible:[transform:translate(1.0625rem,-1rem)] touch:[transform:translate(1.0625rem,-1rem)]'
const FAB_LOCK_TOWARD_START =
  '-left-0.5 [@media(hover:hover)_and_(pointer:fine)]:group-hover:[transform:translate(0.6875rem,-1rem)] group-focus-visible:[transform:translate(0.6875rem,-1rem)] touch:[transform:translate(0.6875rem,-1rem)]'
const FAB_LOCK_CHROME =
  'absolute inset-0 rounded-pill border border-base bg-base [transition:opacity_120ms_var(--chat-ease)_120ms] [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-0 group-focus-visible:opacity-0 touch:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:[transition:opacity_120ms_var(--chat-ease)] group-focus-visible:[transition:opacity_120ms_var(--chat-ease)] touch:[transition:opacity_120ms_var(--chat-ease)]'
const FAB_LOCK_ICON = `relative size-4 [transform:scale(0.75)] ${FAB_LOCK_SLIDE} [@media(hover:hover)_and_(pointer:fine)]:group-hover:[transform:none] group-focus-visible:[transform:none] touch:[transform:none]`
const FAB_UNAUTHORIZED_TRACK =
  'grid grid-cols-[0fr] [transition:grid-template-columns_240ms_var(--chat-ease-expo)_120ms] [@media(hover:hover)_and_(pointer:fine)]:group-hover:[transition:grid-template-columns_240ms_var(--chat-ease-expo)] group-focus-visible:[transition:grid-template-columns_240ms_var(--chat-ease-expo)] touch:[transition:grid-template-columns_240ms_var(--chat-ease-expo)] [@media(hover:hover)_and_(pointer:fine)]:group-hover:grid-cols-[1fr] group-focus-visible:grid-cols-[1fr] touch:grid-cols-[1fr]'
const FAB_UNAUTHORIZED =
  'min-w-0 overflow-hidden invisible opacity-0 [transition:opacity_120ms_var(--chat-ease),visibility_0s_linear_120ms] [@media(hover:hover)_and_(pointer:fine)]:group-hover:visible group-focus-visible:visible touch:visible [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 group-focus-visible:opacity-100 touch:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-hover:[transition:opacity_200ms_var(--chat-ease)_120ms,visibility_0s] group-focus-visible:[transition:opacity_200ms_var(--chat-ease)_120ms,visibility_0s] touch:[transition:opacity_200ms_var(--chat-ease)_120ms,visibility_0s]'
const FAB_LABEL = 'block text-cap-box w-max max-w-64 truncate text-sm leading-5 font-medium whitespace-nowrap'
const FAB_UNAUTHORIZED_TOWARD_END = 'ps-6.5 pe-2 color-warning'
const FAB_UNAUTHORIZED_TOWARD_START = 'ps-7.5 pe-1 color-warning'
const FAB_NOTICE_TOWARD_END = 'ps-2 pe-3 color-base'
const FAB_NOTICE_TOWARD_START = 'ps-3 pe-2 color-base'
const FAB_FOOT = `border-transparent bg-transparent ${FAB_HOVER_LIFT}`

const UNAUTHORIZED_BADGE = 'Unauthorized'
const FAB_ROBOT = 'conciv-fab-rig relative inline-flex'
const FAB_COUNT =
  'absolute -top-1 -end-1 min-w-6 pad-optical-2 inline-flex items-center justify-center rounded-pill bg-primary color-inverted text-xs leading-none font-semibold tabular-nums ring-2 ring-current pointer-events-none anim-pop'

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
  return `${FAB_BASE}${direction} ${options.footer ? FAB_FOOT : FAB_RAISED}`
}

export function ShellFab(props: {
  ref: (el: HTMLButtonElement) => void
  tabRef: (el: HTMLButtonElement) => void
  open: () => boolean
  working: () => boolean
  avoid: () => EmitterRect | undefined
  suppressed: () => '' | undefined
  locked: () => boolean
  waiting: () => readonly AttentionNotice[]
  onToggle: () => void
  layout: LauncherLayout
  api: Accessor<PlaceApi>
  boxes: Accessor<Boxes>
  band: Band
  dock: DockHost
  magnetic: Accessor<boolean>
}): JSX.Element {
  const fabId = createUniqueId()
  const waitingLabel = createMemo(() => waitingSummary(props.waiting()))
  const heldWaiting = createMemo<string | null>(
    (shown) => (props.layout.held() ? shown : waitingLabel()),
    untrack(waitingLabel),
  )
  const badge = (): string | null => (props.locked() ? UNAUTHORIZED_BADGE : heldWaiting())
  const attending = () => props.working() || (!props.locked() && waitingLabel() !== null)
  const rightHalf = () => props.boxes().launcher.labelLeft
  return (
    <DraggableLauncher
      api={props.api}
      boxes={props.boxes}
      band={props.band}
      dock={props.dock}
      magnetic={props.magnetic}
      layout={props.layout}
      suppressed={props.suppressed}
      locked={props.locked}
      working={props.working}
      waiting={() => props.waiting().length}
      tabRef={props.tabRef}
    >
      {(place) => {
        const towardStart = () => badge() !== null && rightHalf() && !place.footer()
        return (
          <Tooltip.Root
            ids={{trigger: fabId}}
            disabled={badge() !== null}
            positioning={{strategy: 'fixed', placement: footPlacement(place.footer(), rightHalf()), gutter: 8}}
          >
            <Tooltip.Trigger
              type="button"
              ref={(element) => {
                props.ref(element)
                activateOnClick(element, props.onToggle)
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
