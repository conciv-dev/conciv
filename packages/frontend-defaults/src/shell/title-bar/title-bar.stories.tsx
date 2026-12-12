import {onMount, type JSX, type ParentProps} from 'solid-js'
import {Portal} from 'solid-js/web'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, fn, userEvent, waitFor, within} from 'storybook/test'
import type {TitlebarItem} from '@conciv/frontend-plugin-api'
import {createChat} from '@conciv/client/chat'
import type {ChatMessage} from '@conciv/types/chat-message-types'
import {storyErrors} from '@conciv/errors'
import {ChatProvider, Thread, useThreadViewport, VIRTUALIZE_THRESHOLD} from '@conciv/ui-kit-chat'
import {storyConnection} from '@internal/test-utils'
import {Button, Popover, StatusDot, Tooltip} from '@conciv/ui-kit-system'
import ArrowLeft from 'lucide-solid/icons/arrow-left'
import MessagesSquare from 'lucide-solid/icons/messages-square'
import Plus from 'lucide-solid/icons/plus'
import RotateCw from 'lucide-solid/icons/rotate-cw'
import {createChatScrollSlot, threadScroll} from '../../app/pane-context.js'
import {TitleBar, useTitleBar} from './title-bar.js'
import {SiteCard} from './site-card.js'
import type {TitleBarScroll} from './fold.types.js'

const meta: Meta = {title: 'conciv/shell/TitleBar', parameters: {layout: 'fullscreen'}}
export default meta
type Story = StoryObj

const PAGE = 'page-explanation-request'
const LIGHTS = 'flex items-center gap-2'
const LIGHT =
  'size-3.5 shrink-0 p-0 border-0 rounded-chat-pill cursor-pointer focus-ring trans-color-bg hover:opacity-80'
const ROW_BUTTON = 'focus-ring rounded-chat-surface-md titlebar-button'
const ROW_ICON = 'icon-line block'
const BAR_FRAME = 'flex flex-1 items-center gap-1 min-w-0 h-full ps-1 pe-1.5'
const DOT = 'focus-ring titlebar-dot shrink-0 rounded-chat-sm'
const NAME = 'flex-1 min-w-0 truncate text-center color-base font-medium'
const BAR_ICON = 'border-0 focus-ring rounded-chat-surface-md titlebar-bar-icon shrink-0'
const CARD = 'p-3 text-chat-sm color-base'
const PANEL_WIDE = 'w-125 h-60 flex flex-col bg-base'
const PANEL_NARROW = 'w-90 h-60 flex flex-col bg-base'
const PANEL_TALL = 'w-125 h-96 flex flex-col bg-base'
const SITE_HOLD = 'site'
const SWEEP_FROM = 340
const SWEEP_TO = 560
const SWEEP_STEP = 2
const MAX_JUMP = 3

function ConnectionCard(props: {items: readonly TitlebarItem[]}): JSX.Element {
  const titleBar = useTitleBar()
  return (
    <Popover.Root
      closeOnInteractOutside={false}
      positioning={{placement: 'bottom-start', gutter: 8}}
      onOpenChange={(details) => {
        if (details.open) titleBar?.().hold(SITE_HOLD)
        else titleBar?.().release(SITE_HOLD)
      }}
    >
      <TitleBar.Fade
        asChild={(fadeProps) => (
          <Popover.Trigger
            asChild={(popoverProps) => (
              <Tooltip.Root ids={{trigger: popoverProps().id}} positioning={{placement: 'bottom'}}>
                <Tooltip.Trigger
                  {...popoverProps(fadeProps({class: DOT}))}
                  asChild={(triggerProps) => (
                    <Button {...triggerProps()} variant="ghost" size="none" aria-label="Connection">
                      <StatusDot tone="success" />
                    </Button>
                  )}
                />
                <Tooltip.Content>Connection</Tooltip.Content>
              </Tooltip.Root>
            )}
          />
        )}
      />
      <Portal>
        <Popover.Positioner>
          <Popover.Content aria-label="Connection">
            <SiteCard.StatusRows items={props.items} />
            <p class={CARD}>Engine connected</p>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  )
}

type RowData = {scroll?: TitleBarScroll | undefined; items?: readonly TitlebarItem[]}

function Row(props: ParentProps<RowData>): JSX.Element {
  return (
    <TitleBar.Root scroll={props.scroll}>
      <TitleBar.Bar>
        <TitleBar.Start>
          <TitleBar.Fade
            asChild={(fadeProps) => (
              <span {...fadeProps({class: LIGHTS})}>
                <Tooltip.Root positioning={{placement: 'bottom'}}>
                  <Tooltip.Trigger
                    asChild={(triggerProps) => (
                      <Button {...triggerProps()} variant="danger" size="none" class={LIGHT} aria-label="Close chat" />
                    )}
                  />
                  <Tooltip.Content>Close chat</Tooltip.Content>
                </Tooltip.Root>
                <Tooltip.Root positioning={{placement: 'bottom'}}>
                  <Tooltip.Trigger
                    asChild={(triggerProps) => (
                      <Button {...triggerProps()} variant="warn" size="none" class={LIGHT} aria-label="Pop out" />
                    )}
                  />
                  <Tooltip.Content>Pop out</Tooltip.Content>
                </Tooltip.Root>
              </span>
            )}
          />
          <TitleBar.Fade
            asChild={(fadeProps) => (
              <Tooltip.Root positioning={{placement: 'bottom'}}>
                <Tooltip.Trigger
                  {...fadeProps({class: ROW_BUTTON})}
                  asChild={(triggerProps) => (
                    <Button {...triggerProps()} variant="ghost" size="none" aria-label="Back">
                      <ArrowLeft class={ROW_ICON} strokeWidth={1.75} aria-hidden="true" />
                    </Button>
                  )}
                />
                <Tooltip.Content>Back</Tooltip.Content>
              </Tooltip.Root>
            )}
          />
        </TitleBar.Start>
        <TitleBar.Center role="group" aria-label="Address">
          <div class={BAR_FRAME}>
            <ConnectionCard items={props.items ?? []} />
            <TitleBar.Keep asChild={(keepProps) => <span {...keepProps({class: NAME})}>{PAGE}</span>} />
            <TitleBar.Fade
              asChild={(fadeProps) => (
                <Tooltip.Root positioning={{placement: 'bottom'}}>
                  <Tooltip.Trigger
                    {...fadeProps({class: BAR_ICON})}
                    asChild={(triggerProps) => (
                      <Button {...triggerProps()} variant="ghost" size="none" aria-label="Reload">
                        <RotateCw class={ROW_ICON} strokeWidth={1.75} aria-hidden="true" />
                      </Button>
                    )}
                  />
                  <Tooltip.Content>Reload</Tooltip.Content>
                </Tooltip.Root>
              )}
            />
          </div>
        </TitleBar.Center>
        <TitleBar.End>
          <TitleBar.Fade
            asChild={(fadeProps) => (
              <Tooltip.Root positioning={{placement: 'bottom'}}>
                <Tooltip.Trigger
                  {...fadeProps({class: ROW_BUTTON})}
                  asChild={(triggerProps) => (
                    <Button {...triggerProps()} variant="ghost" size="none" aria-label="New session">
                      <Plus class={ROW_ICON} strokeWidth={1.75} aria-hidden="true" />
                    </Button>
                  )}
                />
                <Tooltip.Content>New session</Tooltip.Content>
              </Tooltip.Root>
            )}
          />
          <TitleBar.Fade
            asChild={(fadeProps) => (
              <Tooltip.Root positioning={{placement: 'bottom'}}>
                <Tooltip.Trigger
                  {...fadeProps({class: ROW_BUTTON})}
                  asChild={(triggerProps) => (
                    <Button {...triggerProps()} variant="ghost" size="none" aria-label="Session options">
                      <MessagesSquare class={ROW_ICON} strokeWidth={1.75} aria-hidden="true" />
                    </Button>
                  )}
                />
                <Tooltip.Content>Session options</Tooltip.Content>
              </Tooltip.Root>
            )}
          />
        </TitleBar.End>
      </TitleBar.Bar>
      <TitleBar.Content>{props.children}</TitleBar.Content>
    </TitleBar.Root>
  )
}

function Panel(props: ParentProps<RowData & {class: string}>): JSX.Element {
  return (
    <div role="group" aria-label="Panel" class={props.class}>
      <Row scroll={props.scroll} items={props.items}>
        {props.children}
      </Row>
    </div>
  )
}

function Conversation(): JSX.Element {
  return <p class="p-3 text-chat-sm color-muted">The conversation</p>
}

async function expectFullRow(canvasElement: HTMLElement): Promise<void> {
  const c = within(canvasElement)
  await expect(c.getByRole('button', {name: 'Close chat'})).toBeVisible()
  await expect(c.getByRole('group', {name: 'Address'})).toBeVisible()
  await expect(c.getByRole('button', {name: 'Session options'})).toBeVisible()
  await expect(c.getByText(PAGE)).toBeVisible()
}

export const Wide: Story = {
  render: () => (
    <Panel class={PANEL_WIDE}>
      <Conversation />
    </Panel>
  ),
  play: ({canvasElement}) => expectFullRow(canvasElement),
}

export const Narrow: Story = {
  render: () => (
    <Panel class={PANEL_NARROW}>
      <Conversation />
    </Panel>
  ),
  play: ({canvasElement}) => expectFullRow(canvasElement),
}

type RowBoxes = {height: number; centre: number; name: number}

function readRowBoxes(canvasElement: HTMLElement): RowBoxes {
  const c = within(canvasElement)
  return {
    height: c.getByRole('banner').getBoundingClientRect().height,
    centre: c.getByRole('group', {name: 'Address'}).getBoundingClientRect().width,
    name: c.getByText(PAGE).getBoundingClientRect().left,
  }
}

function sweepRow(canvasElement: HTMLElement): RowBoxes {
  const panel = within(canvasElement).getByRole('group', {name: 'Panel'})
  panel.style.width = `${SWEEP_FROM}px`
  let previous = readRowBoxes(canvasElement)
  const largest: RowBoxes = {height: 0, centre: 0, name: 0}
  for (let width = SWEEP_FROM + SWEEP_STEP; width <= SWEEP_TO; width += SWEEP_STEP) {
    panel.style.width = `${width}px`
    const next = readRowBoxes(canvasElement)
    largest.height = Math.max(largest.height, Math.abs(next.height - previous.height))
    largest.centre = Math.max(largest.centre, Math.abs(next.centre - previous.centre))
    largest.name = Math.max(largest.name, Math.abs(next.name - previous.name))
    previous = next
  }
  return largest
}

export const Sweep: Story = {
  render: () => (
    <Panel class={PANEL_NARROW}>
      <Conversation />
    </Panel>
  ),
  play: async ({canvasElement}) => {
    const largest = sweepRow(canvasElement)
    await expect(largest.height).toBeLessThanOrEqual(MAX_JUMP)
    await expect(largest.centre).toBeLessThanOrEqual(MAX_JUMP)
    await expect(largest.name).toBeLessThanOrEqual(MAX_JUMP)
    await expectFullRow(canvasElement)
  },
}

const UNAVAILABLE = 'Couldn’t load this session'
const OUTDATED = 'The engine is older than this widget'
const ROOMY_PANEL = '500px'

type SiteCardArgs = {retry: () => void}

function statusItems(retry: () => void): readonly TitlebarItem[] {
  return [
    {id: 'engine-outdated', label: OUTDATED, icon: 'triangle-alert', tone: 'warning'},
    {id: 'session-unavailable', label: UNAVAILABLE, icon: 'triangle-alert', tone: 'danger', run: retry},
  ]
}

async function openCard(canvasElement: HTMLElement): Promise<HTMLElement> {
  await userEvent.click(within(canvasElement).getByRole('button', {name: 'Connection'}))
  return within(canvasElement.ownerDocument.body).findByRole('dialog', {name: 'Connection'})
}

export const SiteCardRows: StoryObj<SiteCardArgs> = {
  name: 'SiteCard',
  args: {retry: fn()},
  render: (args) => (
    <Panel class={PANEL_NARROW} items={statusItems(args.retry)}>
      <Conversation />
    </Panel>
  ),
  play: async ({args, canvasElement}) => {
    const c = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    const narrow = within(await openCard(canvasElement))
    await waitFor(() => expect(narrow.getByRole('button', {name: UNAVAILABLE})).toBeVisible())
    await expect(narrow.getByRole('button', {name: OUTDATED})).toBeDisabled()
    await expect(narrow.getAllByRole('button').map((row) => row.textContent)).toEqual([UNAVAILABLE, OUTDATED])
    await userEvent.click(narrow.getByRole('button', {name: UNAVAILABLE}))
    await expect(args.retry).toHaveBeenCalledOnce()
    await waitFor(() => expect(page.queryByRole('dialog', {name: 'Connection'})).not.toBeInTheDocument())
    await waitFor(() => expect(c.getByRole('button', {name: 'Connection'})).toHaveFocus())

    c.getByRole('group', {name: 'Panel'}).style.width = ROOMY_PANEL
    const roomy = within(await openCard(canvasElement))
    await expect(roomy.getByText('Engine connected')).toBeVisible()
    await waitFor(() => expect(roomy.queryByRole('button', {name: UNAVAILABLE})).not.toBeInTheDocument())
    await expect(roomy.queryByRole('button', {name: OUTDATED})).not.toBeInTheDocument()
    await expect(args.retry).toHaveBeenCalledOnce()
  },
}

const REPLY = 'The thread keeps the reader where they are while rows above them change size. '.repeat(10)
const SEEDED_PAIRS = Math.ceil(VIRTUALIZE_THRESHOLD / 2) + 2
const MAX_STEPS = 40
const FOLDED_LINE = 30
const TOLERANCE = 1
const DRAG = 40
const ARROW_PX = 12
const PAGE_PX = 120
const ROOM_PX = 40
const ARROW_DOWN: ScrollKey = {key: '{ArrowDown}', px: ARROW_PX, exact: true}
const ARROW_UP: ScrollKey = {key: '{ArrowUp}', px: -ARROW_PX, exact: true}
const PAGE_DOWN: ScrollKey = {key: '{PageDown}', px: PAGE_PX, exact: false}
const HOME: ScrollKey = {key: '{Home}', px: (log) => -log.scrollTop, exact: false}
const MESSAGE = /^(Question|Reply) \d+/
const FIRST_REPLY = /^Reply 1\./
const LAST_REPLY = new RegExp(`^Reply ${SEEDED_PAIRS}\\.`)
const OLDER_REPLY = /^Reply 0\./

function seededPair(turn: number): ChatMessage[] {
  return [
    {id: `question-${turn}`, role: 'user', parts: [{type: 'text', content: `Question ${turn}`}]},
    {id: `reply-${turn}`, role: 'assistant', parts: [{type: 'text', content: `Reply ${turn}. ${REPLY}`}]},
  ]
}

const SEEDED = Array.from({length: SEEDED_PAIRS}, (_, index) => seededPair(index + 1)).flat()

function FoldingThread(): JSX.Element {
  const chat = createChat({threadId: 'title-bar-fold', connection: storyConnection()})
  const slot = createChatScrollSlot()
  onMount(() => chat.setMessages(SEEDED))
  const ShowThread = (): JSX.Element => {
    const viewport = useThreadViewport()
    onMount(() => slot.showChatScroll(threadScroll(viewport)))
    return <></>
  }
  const expandFirstReply = () =>
    chat.setMessages(
      chat
        .messages()
        .map((message): ChatMessage =>
          message.id === 'reply-1'
            ? {...message, parts: [{type: 'text', content: `Reply 1. ${REPLY.repeat(3)}`}]}
            : message,
        ),
    )
  const loadOlder = () => chat.setMessages([...seededPair(0), ...chat.messages()])
  return (
    <div class="flex flex-col gap-2">
      <div class="flex gap-2">
        <button type="button" onClick={expandFirstReply}>
          Expand the first reply
        </button>
        <button type="button" onClick={loadOlder}>
          Load older messages
        </button>
      </div>
      <Panel class={PANEL_TALL} scroll={slot.chatScroll()}>
        <ChatProvider chat={chat}>
          <Thread>
            <ShowThread />
            <Thread.Viewport>
              <Thread.Messages />
            </Thread.Viewport>
          </Thread>
        </ChatProvider>
      </Panel>
    </div>
  )
}

function readBannerLine(canvasElement: HTMLElement): number {
  const c = within(canvasElement)
  const banner = c.getByRole('banner').getBoundingClientRect()
  const address = c.getByRole('group', {name: 'Address'}).getBoundingClientRect()
  return 2 * (address.top + address.height / 2 - banner.top)
}

function readLineBottom(canvasElement: HTMLElement): number {
  return within(canvasElement).getByRole('banner').getBoundingClientRect().top + readBannerLine(canvasElement)
}

async function expectLine(canvasElement: HTMLElement, height: number): Promise<void> {
  await expect(Math.abs(readBannerLine(canvasElement) - height)).toBeLessThanOrEqual(TOLERANCE)
}

async function settlesAt(canvasElement: HTMLElement, height: number): Promise<void> {
  await waitFor(() => expectLine(canvasElement, height))
}

type Shown = {element: HTMLElement; text: string; top: number}

function readFirstVisible(canvasElement: HTMLElement): Shown {
  const c = within(canvasElement)
  const under = readLineBottom(canvasElement)
  const log = c.getByRole('log').getBoundingClientRect()
  const [first] = c
    .getAllByText(MESSAGE)
    .map((element) => ({element, text: element.textContent ?? '', box: element.getBoundingClientRect()}))
    .filter(({box}) => box.bottom > under && box.top < log.bottom)
    .toSorted((above, below) => above.box.top - below.box.top)
  if (!first) throw storyErrors.ELEMENT_MISSING({element: 'visible message'})
  return {element: first.element, text: first.text, top: first.box.top}
}

function isAboveLog(canvasElement: HTMLElement, text: RegExp): boolean {
  const c = within(canvasElement)
  return c.getByText(text).getBoundingClientRect().bottom <= c.getByRole('log').getBoundingClientRect().top - ROOM_PX
}

type ScrollKey = {key: string; px: number | ((log: HTMLElement) => number); exact: boolean}

async function scrollByKey(canvasElement: HTMLElement, {key, px, exact}: ScrollKey): Promise<void> {
  const log = within(canvasElement).getByRole('log')
  await userEvent.click(log)
  const start = readFirstVisible(canvasElement)
  const distance = typeof px === 'number' ? px : px(log)
  await userEvent.keyboard(key)
  const scrolled = new Promise<Event>((resolve) => log.addEventListener('scroll', resolve, {once: true}))
  log.scrollBy({top: distance, behavior: 'instant'})
  const moved = start.top - start.element.getBoundingClientRect().top
  if (exact) await expect(Math.abs(moved - distance)).toBeLessThanOrEqual(TOLERANCE)
  else await expect(moved * distance).toBeGreaterThan(0)
  await scrolled
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()))
}

async function landsAtEnd(canvasElement: HTMLElement): Promise<void> {
  const last = within(canvasElement).getByText(LAST_REPLY)
  await waitFor(async () => {
    const bottom = last.getBoundingClientRect().bottom
    await nextFrame()
    await expect(last.getBoundingClientRect().bottom).toBe(bottom)
  })
}

async function foldsBy(canvasElement: HTMLElement, full: number): Promise<void> {
  await scrollByKey(canvasElement, ARROW_DOWN)
  await waitFor(() => expectLine(canvasElement, full - ARROW_PX))
  await settlesAt(canvasElement, FOLDED_LINE)
}

async function expectReaderStill(
  canvasElement: HTMLElement,
  before: {text: string; top: number; line: number},
): Promise<void> {
  const now = readFirstVisible(canvasElement)
  await expect(now.text).toBe(before.text)
  await expect(Math.abs(now.top - before.top)).toBeLessThanOrEqual(TOLERANCE)
  await expectLine(canvasElement, before.line)
}

function hitAtCentre(element: HTMLElement): Element {
  const box = element.getBoundingClientRect()
  const hit = element.ownerDocument.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
  if (!hit) throw storyErrors.ELEMENT_MISSING({element: 'element under the page name'})
  return hit
}

async function dragBanner(canvasElement: HTMLElement): Promise<void> {
  const name = within(canvasElement).getByText(PAGE)
  const target = hitAtCentre(name)
  const box = name.getBoundingClientRect()
  const at = {clientX: box.left + box.width / 2, clientY: box.top + box.height / 2}
  await userEvent.pointer([
    {keys: '[MouseLeft>]', target, coords: at},
    {target, coords: {...at, clientX: at.clientX + DRAG}},
    {keys: '[/MouseLeft]', target, coords: {...at, clientX: at.clientX + DRAG}},
  ])
}

export const FoldJourney: Story = {
  render: () => <FoldingThread />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    await waitFor(() => expect(c.getByText(LAST_REPLY)).toBeVisible())
    await landsAtEnd(canvasElement)
    const full = readBannerLine(canvasElement)
    await expect(Math.abs(full - c.getByRole('banner').getBoundingClientRect().height)).toBeLessThanOrEqual(TOLERANCE)

    await scrollByKey(canvasElement, HOME)
    await waitFor(() => expect(c.getByText('Question 1')).toBeVisible())
    await expectLine(canvasElement, full)
    await foldsBy(canvasElement, full)
    await expect(c.getByText(PAGE)).toBeVisible()
    await waitFor(() => expect(c.getByRole('button', {name: 'Reload'})).not.toBeVisible())
    await scrollByKey(canvasElement, ARROW_UP)
    await settlesAt(canvasElement, full)

    for (let step = 0; step < MAX_STEPS && !isAboveLog(canvasElement, FIRST_REPLY); step += 1) {
      await scrollByKey(canvasElement, PAGE_DOWN)
    }
    await expect(isAboveLog(canvasElement, FIRST_REPLY)).toBe(true)
    await scrollByKey(canvasElement, ARROW_UP)
    await settlesAt(canvasElement, full)
    const anchored = {...readFirstVisible(canvasElement), line: full}
    const firstReplyHeight = c.getByText(FIRST_REPLY).getBoundingClientRect().height
    await userEvent.click(c.getByRole('button', {name: 'Expand the first reply'}))
    await waitFor(() =>
      expect(c.getByText(FIRST_REPLY).getBoundingClientRect().height).toBeGreaterThan(firstReplyHeight),
    )
    await waitFor(() => expectReaderStill(canvasElement, anchored))
    await userEvent.click(c.getByRole('button', {name: 'Load older messages'}))
    await waitFor(() => expect(c.getByText(OLDER_REPLY)).toBeInTheDocument())
    await waitFor(() => expectReaderStill(canvasElement, anchored))

    await scrollByKey(canvasElement, PAGE_DOWN)
    await settlesAt(canvasElement, FOLDED_LINE)
    await userEvent.hover(c.getByRole('banner'))
    await expectLine(canvasElement, FOLDED_LINE)
    await settlesAt(canvasElement, full)
    await userEvent.unhover(c.getByRole('banner'))
    await settlesAt(canvasElement, FOLDED_LINE)

    await userEvent.click(c.getByRole('log'))
    const back = c.getByRole('button', {name: 'Back'})
    for (let press = 0; press < MAX_STEPS && canvasElement.ownerDocument.activeElement !== back; press += 1) {
      await userEvent.tab({shift: true})
    }
    await expect(back).toHaveFocus()
    await settlesAt(canvasElement, full)
    await userEvent.click(c.getByRole('log'))
    await settlesAt(canvasElement, FOLDED_LINE)

    await userEvent.click(hitAtCentre(c.getByText(PAGE)))
    await settlesAt(canvasElement, full)
    await expect(c.getByRole('banner').contains(canvasElement.ownerDocument.activeElement)).toBe(false)
    await expect(page.queryByRole('listbox')).not.toBeInTheDocument()
    await expect(page.queryByRole('dialog')).not.toBeInTheDocument()
    await userEvent.unhover(c.getByRole('banner'))
    await expectLine(canvasElement, full)
    await foldsBy(canvasElement, full)

    await dragBanner(canvasElement)
    await scrollByKey(canvasElement, ARROW_DOWN)
    await expectLine(canvasElement, FOLDED_LINE)
    await scrollByKey(canvasElement, ARROW_UP)
    await settlesAt(canvasElement, full)
    await foldsBy(canvasElement, full)

    await userEvent.hover(c.getByRole('banner'))
    await settlesAt(canvasElement, full)
    await userEvent.click(c.getByRole('button', {name: 'Connection'}))
    await waitFor(() => expect(page.getByRole('dialog', {name: 'Connection'})).toBeVisible())
    await scrollByKey(canvasElement, ARROW_DOWN)
    await expectLine(canvasElement, full)
    await userEvent.click(c.getByRole('button', {name: 'Connection'}))
    await waitFor(() => expect(page.queryByRole('dialog', {name: 'Connection'})).not.toBeInTheDocument())
    await waitFor(() => expect(c.getByRole('button', {name: 'Connection'})).toHaveFocus())
    await userEvent.unhover(c.getByRole('banner'))

    await foldsBy(canvasElement, full)

    await scrollByKey(canvasElement, HOME)
    await settlesAt(canvasElement, full)
    await foldsBy(canvasElement, full)
    await waitFor(() => expect(c.getByRole('button', {name: 'Scroll to bottom'})).toBeVisible())
    await userEvent.click(c.getByRole('button', {name: 'Scroll to bottom'}))
    await settlesAt(canvasElement, full)
    await waitFor(() => expect(c.getByText(LAST_REPLY)).toBeVisible())
  },
}
