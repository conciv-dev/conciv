import {Show, Suspense, createMemo, createUniqueId, untrack, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {createMediaQuery} from '@solid-primitives/media'
import {useMatchRoute, useRouterState, type RegisteredRouter, type UseMatchRouteOptions} from '@tanstack/solid-router'
import TriangleAlert from 'lucide-solid/icons/triangle-alert'
import {Tooltip, cn} from '@conciv/ui-kit-system'
import {Mascot, robotSkin, type EmitterRect} from '@conciv/mascot/solid'
import type {AttentionNotice} from '../app/attention.js'
import {useLogin} from '../app/login-provider.js'
import {useSettings} from '../app/preferences-provider.js'
import {engineLock} from '../app/reachability.js'
import {useLayers} from '@internal/frontend-app-api/lib/layers'
import {COUNT_BADGE, COUNT_BADGE_DIGITS} from '../lib/badge.js'
import {DraggableLauncher, activateOnClick} from './launcher/drag.js'
import {LOCKED_LABEL} from './launcher/edge-tab.js'
import type {Placement} from './placement.js'

const HALFWAY_TO_HEAD_CENTRE_PERCENT =
  ((0.5 - (robotSkin.headFractions.top + robotSkin.headFractions.bottom) / 2) / 2) * 100

function FabRobot(props: {
  open: () => boolean
  working: () => boolean
  avoid: () => EmitterRect | undefined
}): JSX.Element {
  return (
    <Mascot
      class="size-full"
      style={{translate: `0 ${HALFWAY_TO_HEAD_CENTRE_PERCENT}%`}}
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

const FAB_LIFT_MOTION = 'transition-[transform,box-shadow] duration-140 ease-out'
const FAB_PRESS = 'active:translate-y-0 active:scale-94'
const FAB_ENTER = 'animate-chat-zoom-in animate-duration-[360ms] animate-ease-expo motion-reduce:animate-none'
const FAB_BASE = `group relative w-max p-[3px] rounded-pill border border-base bg-base color-primary text-xl leading-inherit cursor-pointer select-none touch-none pointer-events-auto shadow-lg inline-flex items-center font-sans ${FAB_LIFT_MOTION} ${FAB_ENTER} focus-ring ${FAB_PRESS}`
const FAB_LIFT = 'media-mouse:hover:-translate-y-0.5 media-mouse:hover:scale-100 media-mouse:hover:shadow-lg'
const FAB_BUSY = 'conciv-fab-busy absolute -inset-[3px] rounded-pill pointer-events-none'
const FAB_ATTN = 'border-2 border-primary anim-fab-ring'
const REVEAL_DELAY = 'delay-120 group-data-[revealed]:delay-0'
const FAB_LOCK_MOTION = `transition-opacity duration-120 ease-out ${REVEAL_DELAY} group-data-[revealed]:opacity-0`
const FAB_LOCK = `absolute -bottom-px size-5 icon-sm inline-flex items-center justify-center color-warning pointer-events-none ${FAB_LOCK_MOTION}`
const FAB_LOCK_TOWARD_END = 'left-8'
const FAB_LOCK_TOWARD_START = 'right-8'
const FAB_LOCK_CHROME = `absolute inset-0 rounded-pill border border-base bg-base transition-opacity duration-120 ease-out ${REVEAL_DELAY} group-data-[revealed]:opacity-0`
const FAB_LOCK_ICON = 'relative scale-75'
const FAB_UNAUTHORIZED_TRACK = `grid grid-cols-[0fr] transition-[grid-template-columns] duration-240 ease-expo ${REVEAL_DELAY} group-data-[revealed]:grid-cols-[1fr]`
const FAB_UNAUTHORIZED =
  'min-w-0 overflow-hidden invisible [transition:visibility_0s_linear_120ms] group-data-[revealed]:visible group-data-[revealed]:[transition:visibility_0s]'
const FAB_LABEL_FADE =
  'opacity-0 [transition:opacity_120ms_var(--ease-out)] group-data-[revealed]:opacity-100 group-data-[revealed]:[transition:opacity_200ms_var(--ease-out)_120ms]'
const FAB_LABEL_ICON_FADE =
  'opacity-0 [transition:opacity_120ms_var(--ease-out)] group-data-[revealed]:opacity-100 group-data-[revealed]:[transition:opacity_200ms_var(--ease-out)]'
const FAB_LABEL_ROW = 'flex items-center gap-1.5 w-max text-base'
const FAB_LABEL_ICON = `text-lg icon-md shrink-0 ${FAB_LABEL_ICON_FADE}`
const FAB_LABEL = 'block text-cap-box w-max max-w-3xs truncate text-base leading-5 font-medium whitespace-nowrap'
const FAB_UNAUTHORIZED_TOWARD_END = 'ps-1 pe-2 color-warning'
const FAB_UNAUTHORIZED_TOWARD_START = 'ps-2 pe-1 color-warning'
const FAB_NOTICE_TOWARD_END = 'ps-2 pe-3 color-base'
const FAB_NOTICE_TOWARD_START = 'ps-3 pe-2 color-base'
const FAB_FOOT = 'shadow-none border-transparent bg-transparent media-mouse:hover:shadow-none'

const UNAUTHORIZED_BADGE = 'Unauthorized'
const MOUSE_QUERY = '(hover) and (pointer: fine)'
const TOUCH_QUERY = '(hover: none) and (pointer: coarse)'
const FAB_ROBOT = 'conciv-fab-rig relative inline-flex'
const FAB_COUNT = `${COUNT_BADGE} absolute -top-1 -end-1 bg-primary color-inverted ring-2 ring-current pointer-events-none anim-pop`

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
  return cn(FAB_BASE, options.towardStart && 'flex-row-reverse', FAB_LIFT, options.footer && FAB_FOOT)
}

export function ShellFab(props: {
  ref: (el: HTMLButtonElement) => void
  place: Placement
  working: () => boolean
  waiting: () => readonly AttentionNotice[]
  onToggle: () => void
}): JSX.Element {
  const fabId = createUniqueId()
  const settings = useSettings()
  const matchRoute = useMatchRoute()
  const addressOpen = useRouterState({select: (state) => state.location.search.open === true})
  const routerPending = useRouterState({select: (state) => state.status === 'pending'})
  const showing = (opts: UseMatchRouteOptions<RegisteredRouter, string, string>) => {
    const pending = matchRoute({...opts, pending: true})
    const settled = matchRoute(opts)
    return () => Boolean(routerPending() ? pending() : settled())
  }
  const onPanel = showing({to: '/panel', fuzzy: true})
  const panelOpen = () => onPanel() && addressOpen()
  const layers = useLayers()
  const suppressed = () => (layers.anyHiding() ? '' : undefined)
  const loginLocked = createLoginLocked()
  const locked = () => loginLocked() && !panelOpen()
  const avoid = createMemo((): EmitterRect | undefined => {
    if (!panelOpen() || settings.surface === 'dock') return undefined
    const box = props.place.boxes().panel.box
    return {top: box.top, left: box.left, right: box.left + box.width, bottom: box.top + box.height}
  })
  const waitingLabel = createMemo(() => waitingSummary(props.waiting()))
  const heldWaiting = createMemo<string | null>(
    (shown) => (props.place.layout.held() ? shown : waitingLabel()),
    untrack(waitingLabel),
  )
  const badge = (): string | null => (locked() ? UNAUTHORIZED_BADGE : heldWaiting())
  const attending = () => props.working() || (!locked() && waitingLabel() !== null)
  const rightHalf = () => props.place.boxes().launcher.labelLeft
  const mouse = createMediaQuery(MOUSE_QUERY)
  const touch = createMediaQuery(TOUCH_QUERY)
  const [reveal, setReveal] = createStore({hovered: false, focusVisible: false})
  const revealed = () => touch() || reveal.focusVisible || (mouse() && reveal.hovered)
  return (
    <DraggableLauncher
      place={props.place}
      suppressed={suppressed}
      locked={locked}
      working={props.working}
      waiting={() => props.waiting().length}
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
              data-conciv-suppressed={suppressed()}
              data-revealed={revealed() ? '' : undefined}
              onPointerEnter={() => setReveal('hovered', true)}
              onPointerLeave={() => setReveal('hovered', false)}
              onFocus={(event) => setReveal('focusVisible', event.currentTarget.matches(':focus-visible'))}
              onBlur={() => setReveal('focusVisible', false)}
              inert={suppressed() !== undefined}
              aria-hidden={suppressed() === undefined ? undefined : true}
              aria-label={fabLabel(panelOpen(), badge())}
              aria-busy={props.working()}
              aria-haspopup={locked() ? 'dialog' : undefined}
              aria-expanded={locked() ? undefined : panelOpen()}
              aria-controls={locked() ? undefined : 'conciv-chat-panel'}
            >
              <Suspense>
                <Show when={attending()}>
                  <span class={panelOpen() ? FAB_BUSY : `${FAB_BUSY} ${FAB_ATTN}`} aria-hidden="true" />
                </Show>
              </Suspense>
              <span class={FAB_ROBOT}>
                <FabRobot open={panelOpen} working={props.working} avoid={avoid} />
                <Show when={!locked() && props.waiting().length > 0}>
                  <span class={FAB_COUNT} aria-hidden="true">
                    <span class={COUNT_BADGE_DIGITS}>{props.waiting().length}</span>
                  </span>
                </Show>
              </span>
              <Show when={badge()}>
                {(text) => (
                  <>
                    <span class={FAB_UNAUTHORIZED_TRACK}>
                      <span class={FAB_UNAUTHORIZED}>
                        <span class={`${FAB_LABEL_ROW} ${labelSpacing(locked(), towardStart())}`}>
                          <Show when={locked()}>
                            <TriangleAlert class={FAB_LABEL_ICON} aria-hidden="true" />
                          </Show>
                          <span class={`${FAB_LABEL} ${FAB_LABEL_FADE}`}>{text()}</span>
                        </span>
                      </span>
                    </span>
                    <Show when={locked()}>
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
            <Tooltip.Content>{fabLabel(panelOpen(), null)}</Tooltip.Content>
          </Tooltip.Root>
        )
      }}
    </DraggableLauncher>
  )
}

function createLoginLocked(): () => boolean {
  const login = useLogin()
  return () => login !== undefined && engineLock(login.status()) !== null
}
