import {TONE} from '../lib/tone.js'
import {Icon} from '@conciv/ui-kit-chat'
import {createStore} from 'solid-js/store'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {TitleBar, useTitleBar} from './title-bar/title-bar.js'
import {COUNT_BADGE, COUNT_BADGE_DIGITS} from '../lib/badge.js'
import {createMemo, For, type JSX, onCleanup, Show} from 'solid-js'
import {createEventListener} from '@solid-primitives/event-listener'
import {HoverCard, prefersReducedMotion} from '@conciv/ui-kit-system'
import type {ComposerPillTone, TitlebarItem} from '@conciv/frontend-plugin-api'
import {backOut, POWER2_OUT, POWER3_IN_OUT, POWER3_OUT} from '../lib/easing.js'

const FOOTPRINT =
  'w-[clamp(0px,calc((100cqi_-_400px)_*_1.15),46px)] [clip-path:inset(-100vh_min(0px,calc((46px_-_100%)_*_100000_-_100vw))_-100vh_-100vw)] leading-[clamp(14px,4cqi,16px)] icon-xl relative z-raised h-7 shrink-0'
const GROUP = 'absolute w-16 h-7 z-raised'
const BACKDROP = 'absolute -start-0.5 top-0 h-7 bg-base'
const BACKDROP_FILL = 'block size-full bg-hover'
const ITEM_BASE =
  'absolute start-0 top-0 inline-flex items-center justify-center size-7 p-0 rounded-sm border-none cursor-pointer trans-chip focus-ring'
const ITEM = `${ITEM_BASE} bg-transparent hover:bg-active`
const ITEM_CURRENT = `${ITEM_BASE} bg-active`
const CHIP = 'block rounded-sm'
const CHIP_REST = `${CHIP} bg-base`
const GLYPH = 'block p-0.5 rounded-sm'
const GLYPH_REST = `${GLYPH} bg-hover`
const ICON = 'block'
const COUNT = `${COUNT_BADGE} absolute start-6 top-0.5 bg-active color-base pointer-events-none`
const CARD = 'grid-icon-body gap-y-0.5 gap-x-[var(--optical-px)] pad-optical-3.25 min-w-40 max-w-2xs'
const CARD_ICON = 'col-start-1 row-start-1 flex svg:block'
const CARD_LABEL = 'font-medium text-cap-box color-base'
const CARD_DESCRIPTION = 'color-faint'

const SLOT = 28
const REST_STEP = 6
const REST_DEPTH = 3
const REST_SCALE = [1, 0.88, 0.76, 0.76]
const REST_OPACITY = [1, 0.55, 0.3, 0]
const BACKDROP_TAIL = 22
const BACKDROP_MASK = 'linear-gradient(to right, black calc(100% - 18px), transparent)'
const DWELL_MS = 220
const FOLD_DELAY_MS = 160
const PANEL = '[data-conciv-panel]'
const PANEL_INSET = 12
const MOTION_ID = 'status-group'

type Frame = Readonly<Partial<Record<'translate' | 'scale' | 'opacity' | 'width', string>>>
type Timing = {readonly duration: number; readonly delay: number; readonly easing: string}
type Move = {readonly element: HTMLElement; readonly frame: Frame; readonly timing: Timing}
type Place = {readonly index: number; readonly count: number}
type CardState = {spread: boolean; open: boolean; value: string | null}

function rank(tone: ComposerPillTone | undefined): number {
  if (tone === 'danger') return 0
  return tone === 'warning' ? 1 : 2
}

export function orderTitlebarItems(items: readonly TitlebarItem[]): readonly TitlebarItem[] {
  return items.toSorted((a, b) => rank(a.tone) - rank(b.tone))
}

export function toneClass(tone: ComposerPillTone | undefined): string {
  return tone ? TONE[tone] : 'color-faint'
}

export function runTitlebarItem(item: TitlebarItem, log: ReturnType<typeof useLog>): void {
  const run = item.run
  if (!run) return
  void Promise.try(run).catch((cause: unknown) =>
    log.error({message: 'a titlebar item action failed', action: 'plugin', error: cause}),
  )
}

function timing(duration: number, rest: {readonly delay?: number; readonly easing: string}): Timing {
  if (prefersReducedMotion()) return {duration: 0, delay: 0, easing: rest.easing}
  return {duration, delay: rest.delay ?? 0, easing: rest.easing}
}

function iconFrame(spread: boolean, index: number): Frame {
  if (spread) return {translate: `${index * SLOT}px 0px`, scale: '1', opacity: '1'}
  const depth = Math.min(index, REST_DEPTH)
  return {
    translate: `${depth * REST_STEP}px 0px`,
    scale: String(REST_SCALE[depth] ?? 0),
    opacity: String(REST_OPACITY[depth] ?? 0),
  }
}

function iconTiming(spread: boolean, place: Place): Timing {
  if (spread) return timing(500, {delay: place.index * 35, easing: backOut(1.5)})
  return timing(340, {delay: (place.count - 1 - place.index) * 25, easing: POWER3_IN_OUT})
}

function countFrame(spread: boolean): Frame {
  return spread ? {scale: '0.4', opacity: '0'} : {scale: '1', opacity: '1'}
}

function countTiming(spread: boolean): Timing {
  return spread ? timing(180, {easing: POWER2_OUT}) : timing(240, {delay: 220, easing: backOut(2)})
}

function backdropFrame(spread: boolean, count: number): Frame {
  return spread ? {width: `${count * SLOT + BACKDROP_TAIL}px`, opacity: '1'} : {width: '0px', opacity: '0'}
}

function backdropTiming(spread: boolean): Timing {
  return spread ? timing(420, {easing: POWER3_OUT}) : timing(340, {delay: 40, easing: POWER3_IN_OUT})
}

function itemClass(card: CardState, id: string): string {
  return card.spread && card.open && card.value === id ? ITEM_CURRENT : ITEM
}

function liveFrame(element: HTMLElement, frame: Frame): Frame {
  const style = getComputedStyle(element)
  return Object.fromEntries(Object.keys(frame).map((key) => [key, style.getPropertyValue(key)]))
}

function play(element: HTMLElement, move: {readonly from: Frame; readonly to: Frame; readonly timing: Timing}): void {
  element
    .getAnimations()
    .filter((animation) => animation.id === MOTION_ID)
    .forEach((animation) => animation.cancel())
  if (move.timing.duration === 0) return
  element.animate([move.from, move.to], {id: MOTION_ID, ...move.timing, fill: 'backwards'})
}

function leaves(group: HTMLElement | undefined, next: EventTarget | null): boolean {
  return !(next instanceof Node && group?.contains(next))
}

export function StatusGroup(props: {items: readonly TitlebarItem[]}): JSX.Element {
  const ordered = createMemo(() => orderTitlebarItems(props.items))
  return (
    <Show when={ordered().length > 0}>
      <TitleBar.Fade
        asChild={(fadeProps) => (
          <div {...fadeProps({class: FOOTPRINT})}>
            <Group items={ordered()} />
          </div>
        )}
      />
    </Show>
  )
}

function Group(props: {items: readonly TitlebarItem[]}): JSX.Element {
  const log = useLog()
  const titleBar = useTitleBar()
  const [card, setCard] = createStore<CardState>({spread: false, open: false, value: null})
  const count = () => props.items.length
  const current = () => props.items.find((item) => item.id === card.value)
  const shown = createMemo<TitlebarItem | undefined>((last) => current() ?? last)
  let group: HTMLDivElement | undefined
  let backdrop: HTMLSpanElement | undefined
  let badge: HTMLSpanElement | undefined
  const fold: {timer: ReturnType<typeof setTimeout> | undefined} = {timer: undefined}
  const cancelFold = () => clearTimeout(fold.timer)
  onCleanup(cancelFold)

  const moves = (spread: boolean): readonly Move[] => {
    const icons = [...(group?.querySelectorAll<HTMLElement>('[data-part="trigger"]') ?? [])].map((element, index) => ({
      element,
      frame: iconFrame(spread, index),
      timing: iconTiming(spread, {index, count: count()}),
    }))
    const veil = backdrop
      ? [{element: backdrop, frame: backdropFrame(spread, count()), timing: backdropTiming(spread)}]
      : []
    const tally = badge?.isConnected ? [{element: badge, frame: countFrame(spread), timing: countTiming(spread)}] : []
    return [...icons, ...veil, ...tally]
  }

  const turn = (spread: boolean) => {
    cancelFold()
    if (card.spread === spread) return
    const planned = moves(spread).map((move) => ({...move, from: liveFrame(move.element, move.frame)}))
    setCard(spread ? {spread} : {spread, open: false})
    planned.forEach((move) => play(move.element, {from: move.from, to: move.frame, timing: move.timing}))
  }

  const scheduleFold = () => {
    cancelFold()
    fold.timer = setTimeout(() => turn(false), FOLD_DELAY_MS)
  }

  const show = (item: TitlebarItem) => setCard({open: true, value: item.id})

  createEventListener(
    () => group?.ownerDocument,
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || !card.spread) return
      event.preventDefault()
      turn(false)
    },
    {capture: true},
  )

  const activate = (item: TitlebarItem) => {
    if (!item.run) return show(item)
    turn(false)
    runTitlebarItem(item, log)
  }

  return (
    <HoverCard.Root
      open={card.open && current() !== undefined}
      triggerValue={card.value}
      openDelay={DWELL_MS}
      positioning={{
        placement: 'bottom',
        boundary: () => group?.closest(PANEL) ?? 'clippingAncestors',
        overflowPadding: PANEL_INSET,
      }}
      onOpenChange={(details) => {
        if (details.open) setCard('open', true)
      }}
      onTriggerValueChange={(details) => setCard('value', details.value)}
    >
      <div
        ref={(element) => (group = element)}
        role="group"
        aria-label="Status"
        class={GROUP}
        inert={titleBar?.().statusShown === false ? true : undefined}
        on:pointerover={() => turn(true)}
        on:pointerout={(event: PointerEvent) => {
          if (leaves(group, event.relatedTarget)) scheduleFold()
        }}
        on:focusin={() => turn(true)}
        on:focusout={(event: FocusEvent) => {
          if (leaves(group, event.relatedTarget)) scheduleFold()
        }}
      >
        <span
          ref={(element) => (backdrop = element)}
          class={BACKDROP}
          style={{...backdropFrame(card.spread, count()), 'mask-image': BACKDROP_MASK}}
          aria-hidden="true"
        >
          <span class={BACKDROP_FILL} />
        </span>
        <For each={props.items}>
          {(item, index) => (
            <HoverCard.Trigger
              type="button"
              value={item.id}
              class={itemClass(card, item.id)}
              style={{...iconFrame(card.spread, index()), 'z-index': count() - index()}}
              aria-label={item.title ?? item.label}
              aria-pressed={item.pressed}
              aria-busy={item.busy}
              onFocus={() => show(item)}
              onClick={() => activate(item)}
            >
              <span class={card.spread ? CHIP : CHIP_REST}>
                <span class={card.spread ? GLYPH : GLYPH_REST}>
                  <Icon name={item.icon} class={`${ICON} ${toneClass(item.tone)}`} />
                </span>
              </span>
            </HoverCard.Trigger>
          )}
        </For>
        <Show when={count() > 1}>
          <span
            ref={(element) => (badge = element)}
            class={COUNT}
            style={{...countFrame(card.spread), 'z-index': count() + 1}}
            aria-hidden="true"
          >
            <span class={COUNT_BADGE_DIGITS}>{count()}</span>
          </span>
        </Show>
        <HoverCard.Content role="group" aria-label="Status detail">
          <Show when={shown()}>
            {(item) => (
              <div class={CARD}>
                <span data-part="icon" class={`${CARD_ICON} ${toneClass(item().tone)}`}>
                  <Icon name={item().icon} />
                </span>
                <span class={CARD_LABEL}>{item().label}</span>
                <Show when={item().description}>
                  <span class={CARD_DESCRIPTION}>{item().description}</span>
                </Show>
              </div>
            )}
          </Show>
        </HoverCard.Content>
      </div>
    </HoverCard.Root>
  )
}
