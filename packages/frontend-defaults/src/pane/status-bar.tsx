import {Show, createEffect, createMemo, mergeProps, untrack, type ComponentProps, type JSX} from 'solid-js'
import {ScrollArea, TabsPrimitive as Tabs, TruncatedText} from '@conciv/ui-kit-system'
import type {IconName} from '@conciv/frontend-plugin-api'
import {Icon, type SessionStatus, type SessionStatusKind} from '@conciv/ui-kit-chat'
import {viewTabId, viewTabPanelId} from '@internal/frontend-app-api/lib/view-tab-ids'
import {opensElsewhere} from '../lib/modified-click.js'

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

const BAR =
  'flex items-stretch select-none bg-chat-statusbar-bg border-t border-t-solid border-t-chat-line-soft font-chat-mono'
type ChipKind = Exclude<SessionStatusKind, 'unstarted'>
type ChipStatus = SessionStatus & {kind: ChipKind}

const CHIP: Record<ChipKind, string> = {
  running: 'bg-chat-status-running',
  stopping: 'bg-chat-status-waiting',
  waiting: 'bg-chat-status-waiting',
  failed: 'bg-chat-status-failed',
  stopped: 'bg-chat-status-done',
  done: 'bg-chat-status-done',
}
const CHIP_BASE =
  'flex-none flex items-center gap-1.5 px-2.5 text-chat-micro font-bold uppercase tracking-chat-caps text-chat-on-status'
const CAP = 'block text-cap-box'
const CHIP_DOT = 'chat-statusbar-chip-dot flex-none size-1.5 rounded-chat-pill bg-chat-on-status anim-run-ring'
const CELL_BOX = 'flex-none items-center pad-optical-4.25 text-chat-xs text-chat-text-2'
const CELL = `flex ${CELL_BOX}`
const DIFF = `hidden @sm:flex ${CELL_BOX} border-s border-s-solid border-s-chat-line-soft`
const DIFF_FILES = `${CAP} text-chat-text-3`
const DIFF_ADDS = `${CAP} text-chat-success`
const DIFF_DELS = `${CAP} text-chat-danger`
const VIEW_GROUP = 'flex-1 flex flex-col min-w-0'
const VIEW_SCROLL = 'flex flex-1 justify-end min-w-0'
const VIEW_VIEWPORT = 'flex min-w-0 scroll-px-6 scrollbar-hidden mask-scroll-fade-x'
const VIEW_CONTENT = 'flex'
const VIEW_LIST = 'relative flex items-stretch'
const VIEW_BTN =
  'flex-none flex items-center pad-optical-4.25 text-chat-xs font-medium text-chat-text-2 bg-transparent border-none border-s border-s-solid border-s-chat-line-soft cursor-pointer trans-color-bg motion-reduce:transition-none hover:bg-chat-fill data-selected:text-chat-text-hi data-selected:bg-chat-fill'
const VIEW_LINE = 'flex items-center gap-1.5 min-w-0'
const VIEW_ICON = 'flex-none icon-line'
const VIEW_LABEL = 'hidden @sm:block text-cap-box font-chat truncate max-w-24'
const PLUGIN_LABEL =
  'flex items-baseline gap-1.5 min-w-0 max-w-24 overflow-hidden whitespace-nowrap font-chat svg:flex-none svg:self-center svg:size-3'
const VIEW_HINT = 'font-chat text-chat-hint ps-1.5 border-s border-s-solid border-s-chat-frame-line'
const VIEW_HINT_DIGIT = `${CAP} font-chat-mono text-chat-micro`
const VIEW_INDICATOR = 'chat-view-indicator top-0 h-0.5 bg-chat-accent w-$width left-$left indicator-motion'

const VIEW_STRIP = '[data-scope="scroll-area"][data-part="viewport"]'

function scrollPadding(value: string): number {
  const parsed = Number.parseFloat(value)
  return Number.isNaN(parsed) ? 0 : parsed
}

function revealInStrip(element: HTMLElement): void {
  const strip = element.closest(VIEW_STRIP)
  if (strip === null) return
  const tab = element.getBoundingClientRect()
  const view = strip.getBoundingClientRect()
  const style = getComputedStyle(strip)
  const hiddenBefore = Math.min(tab.left - scrollPadding(style.scrollPaddingLeft) - view.left, 0)
  const hiddenAfter = Math.max(tab.right + scrollPadding(style.scrollPaddingRight) - view.right, 0)
  strip.scrollBy({left: hiddenBefore + hiddenAfter})
}

function revealWhenShown(element: HTMLElement, shown: () => boolean): void {
  createEffect(() => {
    if (shown()) revealInStrip(element)
  })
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
          <span class={`${CHIP_BASE} ${CHIP[chip().kind]}`} role="status" title={chip().reason}>
            <Show when={chip().kind === 'running'}>
              <span class={CHIP_DOT} aria-hidden="true" />
            </Show>
            <span class={CAP}>{chip().label}</span>
          </span>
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
