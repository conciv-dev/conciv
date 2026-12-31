import {opensElsewhere} from '../lib/modified-click.js'
import type {IconName} from '@conciv/frontend-plugin-api'
import {createResizeObserver} from '@solid-primitives/resize-observer'
import {Icon, type SessionStatus, type SessionStatusKind} from '@conciv/ui-kit-chat'
import {viewTabId, viewTabPanelId} from '@internal/frontend-app-api/lib/view-tab-ids'
import {ScrollArea, TabsPrimitive as Tabs, Tooltip, TruncatedText} from '@conciv/ui-kit-system'
import {type ComponentProps, createEffect, createMemo, type JSX, mergeProps, Show, untrack} from 'solid-js'

export type StatusBarView = {
  id: string
  label: string
  icon?: IconName
  content?: () => JSX.Element
  missing?: boolean
}

type TabRender = NonNullable<ComponentProps<typeof Tabs.Trigger>['asChild']>

type StatusBarTabProps = {
  view: StatusBarView
  index: number
  asChild?: TabRender
}

type StatusBarProps = {
  status: SessionStatus
  elapsedLabel: string
  diff: {files: number; adds: number; dels: number}
  activeView: string
  onSelectView: (view: string) => void
  children: JSX.Element
}

const BAR = 'flex items-stretch select-none bg-base border-t border-t-solid border-base font-mono'
type ChipKind = Exclude<SessionStatusKind, 'unstarted'>
type ChipStatus = SessionStatus & {kind: ChipKind}

const CHIP: Record<ChipKind, string> = {
  running: 'bg-primary',
  stopping: 'bg-warning',
  waiting: 'bg-warning',
  failed: 'bg-error',
  stopped: 'bg-success',
  done: 'bg-success',
}
const CHIP_BASE =
  'flex-none flex items-center gap-1.5 px-2.5 text-xs leading-none font-bold uppercase tracking-chat-caps color-inverted'
const CAP = 'block text-cap-box'
const CHIP_DOT = 'chat-statusbar-chip-dot flex-none size-1.5 rounded-pill bg-current color-inverted anim-run-ring'
const CELL_BOX = 'flex-none items-center pad-optical-4.25 text-xs color-muted'
const CELL = `flex ${CELL_BOX}`
const DIFF = `hidden @sm:flex ${CELL_BOX} gap-[var(--optical-px)] border-s border-s-solid border-base`
const DIFF_FILES = `${CAP} color-faint`
const DIFF_ADDS = `${CAP} color-success`
const DIFF_DELS = `${CAP} color-error`
const VIEW_GROUP = 'flex-1 flex flex-col min-w-0'
const VIEW_SCROLL = 'flex flex-1 justify-end min-w-0'
const SCROLL_FADE_X =
  '[--fade-start:0rem] [--fade-end:0rem] [&[data-overflow-x]:not([data-at-left])]:[--fade-start:1.5rem] [&[data-overflow-x]:not([data-at-right])]:[--fade-end:1.5rem] [&[data-overflow-x]]:[mask-image:linear-gradient(to_right,transparent,#000_var(--fade-start),#000_calc(100%_-_var(--fade-end)),transparent)]'
const VIEW_VIEWPORT = `flex min-w-0 scroll-px-6 scrollbar-hidden ${SCROLL_FADE_X}`
const VIEW_CONTENT = 'flex'
const VIEW_LIST = 'relative flex items-stretch'
const VIEW_BTN =
  'flex-none flex items-center pad-optical-4.25 text-xs font-medium color-muted bg-transparent border-none border-s border-s-solid border-base cursor-pointer trans-color-bg motion-reduce:transition-none hover:bg-hover data-selected:color-base data-selected:bg-hover'
const VIEW_LINE = 'flex items-center gap-1.5 min-w-0'
const VIEW_ICON = 'flex-none'
const VIEW_LABEL = 'hidden @sm:block text-cap-box font-sans truncate max-w-24'
const PLUGIN_LABEL =
  'flex items-baseline gap-1.5 min-w-0 max-w-24 overflow-hidden whitespace-nowrap font-sans svg:flex-none svg:self-center'
const VIEW_HINT = 'font-sans color-faint ps-1.5 border-s border-s-solid border-base'
const VIEW_HINT_DIGIT = `${CAP} font-mono text-xs leading-none`
const VIEW_INDICATOR =
  'chat-view-indicator top-0 h-0.5 bg-primary w-$width left-$left [--transition-duration:200ms] [--transition-timing-function:var(--ease-expo)] motion-reduce:[--transition-duration:0ms]'

const STRIP = '[data-scope="scroll-area"][data-part="viewport"]'

function scrollInset(value: string): number {
  return parseFloat(value) || 0
}

function stripScale(strip: HTMLElement, visualWidth: number): number {
  const ratio = visualWidth / strip.offsetWidth
  return Number.isFinite(ratio) && ratio > 0 ? ratio : 1
}

function hiddenPastStripEdge(element: HTMLElement, strip: HTMLElement): number {
  const inset = getComputedStyle(strip)
  const tab = element.getBoundingClientRect()
  const view = strip.getBoundingClientRect()
  const scale = stripScale(strip, view.width)
  const left = (view.left - tab.left) / scale + scrollInset(inset.scrollPaddingLeft)
  const right = (tab.right - view.right) / scale + scrollInset(inset.scrollPaddingRight)
  return left > 0 ? -left : Math.max(right, 0)
}

function revealWhenShown(element: HTMLElement, shown: () => boolean): void {
  const reveal = () => {
    if (!shown()) return
    const strip = element.closest<HTMLElement>(STRIP)
    if (strip) strip.scrollBy({left: hiddenPastStripEdge(element, strip)})
  }
  createEffect(reveal)
  createResizeObserver(() => element.parentElement, reveal)
}

function chipStatus(status: SessionStatus): ChipStatus | undefined {
  if (status.kind === 'unstarted') return undefined
  return {...status, kind: status.kind}
}

export function StatusBarTab(props: StatusBarTabProps): JSX.Element {
  const content = untrack(() => props.view.content)
  const render = (reveal: (element: HTMLElement) => void): TabRender | undefined => {
    const asChild = props.asChild
    if (asChild === undefined) return undefined
    return (trigger) => asChild((own) => trigger(mergeProps(own, {ref: reveal})))
  }
  return (
    <Tabs.Context>
      {(tabs) => {
        const shown = createMemo(() => tabs().value === props.view.id)
        const reveal = (element: HTMLElement) => revealWhenShown(element, shown)
        return (
          <Tabs.Trigger
            ref={reveal}
            class={VIEW_BTN}
            value={props.view.id}
            aria-label={content ? (props.view.missing ? props.view.label : undefined) : props.view.label}
            asChild={render(reveal)}
          >
            <span class={VIEW_LINE}>
              <Show when={props.view.icon}>{(icon) => <Icon name={icon()} class={VIEW_ICON} />}</Show>
              {content ? (
                <span class={PLUGIN_LABEL}>{content()}</span>
              ) : (
                <TruncatedText class={VIEW_LABEL} text={props.view.label} />
              )}
              <span class={VIEW_HINT} aria-hidden="true">
                <span class={VIEW_HINT_DIGIT}>{props.index + 1}</span>
              </span>
            </span>
          </Tabs.Trigger>
        )
      }}
    </Tabs.Context>
  )
}

export function StatusBar(props: StatusBarProps): JSX.Element {
  return (
    <div class={BAR} role="toolbar" aria-label="Session status">
      <Show when={chipStatus(props.status)}>
        {(chip) => (
          <Tooltip.Root disabled={chip().reason === undefined}>
            <Tooltip.Trigger
              asChild={(triggerProps) => (
                <span
                  {...triggerProps()}
                  class={`${CHIP_BASE} ${CHIP[chip().kind]}`}
                  role="status"
                  aria-description={chip().reason}
                >
                  <Show when={chip().kind === 'running'}>
                    <span class={CHIP_DOT} aria-hidden="true" />
                  </Show>
                  <span class={CAP}>{chip().label}</span>
                </span>
              )}
            />
            <Tooltip.Content>{chip().reason}</Tooltip.Content>
          </Tooltip.Root>
        )}
      </Show>
      <span class={CELL}>
        <span class={CAP}>{props.elapsedLabel}</span>
      </span>
      <Show when={props.diff.files > 0}>
        <span class={DIFF}>
          <span class={DIFF_FILES}>
            {props.diff.files} {props.diff.files === 1 ? 'file' : 'files'}
          </span>
          <span class={DIFF_ADDS}>+{props.diff.adds}</span>
          <span class={DIFF_DELS}>−{props.diff.dels}</span>
        </span>
      </Show>
      <Tabs.Root
        class={VIEW_GROUP}
        value={props.activeView}
        onValueChange={(details, change) => {
          if (opensElsewhere(change.event)) return
          props.onSelectView(details.value)
        }}
        ids={{trigger: viewTabId, content: viewTabPanelId}}
      >
        <ScrollArea.Root class={VIEW_SCROLL}>
          <ScrollArea.Viewport class={VIEW_VIEWPORT}>
            <ScrollArea.Content class={VIEW_CONTENT}>
              <Tabs.List class={VIEW_LIST} aria-label="Session views">
                {props.children}
                <Tabs.Indicator class={VIEW_INDICATOR} />
              </Tabs.List>
            </ScrollArea.Content>
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Tabs.Root>
    </div>
  )
}
