import {type JSX, type ParentProps} from 'solid-js'
import {Portal} from 'solid-js/web'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, fn, userEvent, waitFor, within} from 'storybook/test'
import type {TitlebarItem} from '@conciv/frontend-plugin-api'
import {Button, Popover, StatusDot, Tooltip} from '@conciv/ui-kit-system'
import ArrowLeft from 'lucide-solid/icons/arrow-left'
import MessagesSquare from 'lucide-solid/icons/messages-square'
import Plus from 'lucide-solid/icons/plus'
import RotateCw from 'lucide-solid/icons/rotate-cw'
import {TitleBar, useTitleBar} from './title-bar.js'
import {SiteCard} from './site-card.js'
import type {TitleBarScroll} from './fold.types.js'
import {TITLEBAR_BAR_ICON, TITLEBAR_BUTTON, TITLEBAR_DOT} from './title-bar-classes.js'

const meta: Meta = {title: 'conciv/shell/TitleBar', parameters: {layout: 'fullscreen'}}
export default meta
type Story = StoryObj

const PAGE = 'page-explanation-request'
const LIGHTS = 'flex items-center gap-2'
const LIGHT = 'size-3.5 shrink-0 p-0 rounded-pill cursor-pointer focus-ring trans-color-bg hover:opacity-80'
const ROW_BUTTON = `focus-ring rounded-lg ${TITLEBAR_BUTTON}`
const ROW_ICON = 'block'
const BAR_FRAME = 'flex flex-1 items-center gap-1 min-w-0 h-full px-1'
const DOT = `focus-ring ${TITLEBAR_DOT} shrink-0 rounded-lg`
const NAME = 'flex-1 min-w-0 truncate text-center color-base font-medium'
const BAR_ICON = `focus-ring rounded-lg ${TITLEBAR_BAR_ICON} shrink-0`
const CARD = 'p-3 text-sm color-base'
const PANEL_WIDE = 'w-lg h-56 flex flex-col bg-base'
const PANEL_NARROW = 'w-sm h-56 flex flex-col bg-base'
const SITE_HOLD = 'site'
const SWEEP_FROM = 340
const SWEEP_TO = 560
const SWEEP_STEP = 4
const ROOM_ORDER = ['tight', 'snug', 'roomy']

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
              <Tooltip.Root ids={{trigger: popoverProps().id}}>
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
                <Tooltip.Root>
                  <Tooltip.Trigger
                    asChild={(triggerProps) => (
                      <Button {...triggerProps()} variant="danger" size="none" class={LIGHT} aria-label="Close chat" />
                    )}
                  />
                  <Tooltip.Content>Close chat</Tooltip.Content>
                </Tooltip.Root>
                <Tooltip.Root>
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
              <Tooltip.Root>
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
                <Tooltip.Root>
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
              <Tooltip.Root>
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
              <Tooltip.Root>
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
  return <p class="p-3 text-sm color-muted">The conversation</p>
}

async function expectFullRow(canvasElement: HTMLElement): Promise<void> {
  const c = within(canvasElement)
  await expect(await c.findByRole('button', {name: 'Close chat'})).toBeVisible()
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

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
}

function readRoom(canvasElement: HTMLElement): string {
  return within(canvasElement).getByRole('banner').getAttribute('data-room') ?? ''
}

async function sweepRow(canvasElement: HTMLElement): Promise<string[]> {
  const panel = within(canvasElement).getByRole('group', {name: 'Panel'})
  const rooms: string[] = []
  for (let width = SWEEP_FROM; width <= SWEEP_TO; width += SWEEP_STEP) {
    panel.style.width = `${width}px`
    await nextFrame()
    const room = readRoom(canvasElement)
    if (rooms.at(-1) !== room) rooms.push(room)
  }
  return rooms
}

export const Sweep: Story = {
  render: () => (
    <Panel class={PANEL_NARROW}>
      <Conversation />
    </Panel>
  ),
  play: async ({canvasElement}) => {
    const rooms = await sweepRow(canvasElement)
    await expect(rooms, 'the row widens through each room once, in order').toEqual(ROOM_ORDER)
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
    await waitFor(() => expect(narrow.getByRole('button', {name: OUTDATED})).toBeDisabled())
    await waitFor(() =>
      expect(narrow.getAllByRole('button').map((row) => row.textContent)).toEqual([UNAVAILABLE, OUTDATED]),
    )
    await userEvent.click(narrow.getByRole('button', {name: UNAVAILABLE}))
    await expect(args.retry).toHaveBeenCalledOnce()
    await waitFor(() => expect(page.queryByRole('dialog', {name: 'Connection'})).not.toBeInTheDocument())
    await waitFor(() => expect(c.getByRole('button', {name: 'Connection'})).toHaveFocus())

    c.getByRole('group', {name: 'Panel'}).style.width = ROOMY_PANEL
    const roomy = within(await openCard(canvasElement))
    await expect(await roomy.findByText('Engine connected')).toBeVisible()
    await waitFor(() => expect(roomy.queryByRole('button', {name: UNAVAILABLE})).not.toBeInTheDocument())
    await waitFor(() => expect(roomy.queryByRole('button', {name: OUTDATED})).not.toBeInTheDocument())
    await expect(args.retry).toHaveBeenCalledOnce()
  },
}
