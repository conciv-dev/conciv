import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import {For} from 'solid-js'
import {createStore} from 'solid-js/store'
import {Button} from './button.js'
import {Drawer} from './drawer.js'

const meta: Meta = {title: 'ui-kit-system/Drawer'}
export default meta
type Story = StoryObj

const ROW = 'flex flex-wrap items-center gap-1.5'
const LOG_LINES = Array.from(
  {length: 40},
  (_, index) => `12:04:${String(index).padStart(2, '0')} request ${index + 1} answered in ${20 + index} ms`,
)
const PLACEMENTS = ['bottom', 'top', 'start', 'end'] as const

function LogDetails() {
  const [state, setState] = createStore({open: false})
  return (
    <Drawer.Root open={state.open} onOpenChange={(details) => setState('open', details.open)}>
      <Drawer.Trigger asChild={(triggerProps) => <Button {...triggerProps()}>Open log details</Button>} />
      <Drawer.Portal>
        <Drawer.Backdrop />
        <Drawer.Positioner>
          <Drawer.Content>
            <Drawer.Grabber>
              <Drawer.GrabberIndicator />
            </Drawer.Grabber>
            <Drawer.Header>
              <Drawer.Title>Log details</Drawer.Title>
              <Drawer.CloseTrigger />
            </Drawer.Header>
            <Drawer.Body>
              <Drawer.Description>The request took 42 ms and returned 200.</Drawer.Description>
            </Drawer.Body>
          </Drawer.Content>
        </Drawer.Positioner>
      </Drawer.Portal>
    </Drawer.Root>
  )
}

function SnapPointsExample() {
  const [state, setState] = createStore({open: false})
  return (
    <div>
      <Button onClick={() => setState('open', true)}>Open with snap points</Button>
      <Drawer
        open={state.open}
        onOpenChange={(open) => setState('open', open)}
        title="Drawer with snap points"
        snapPoints={[0.25, 0.5, 1]}
      >
        <p class="m-0">
          It snaps at a quarter, half and all of the viewport height. Drag the grabber or swipe it away.
        </p>
      </Drawer>
    </div>
  )
}

function SwipeDirectionExample() {
  const [state, setState] = createStore<{open: (typeof PLACEMENTS)[number] | null}>({open: null})
  return (
    <div class={ROW}>
      <For each={PLACEMENTS}>
        {(placement) => (
          <>
            <Button variant="outline" onClick={() => setState('open', placement)}>
              Open from {placement}
            </Button>
            <Drawer
              open={state.open === placement}
              onOpenChange={(open) => setState('open', open ? placement : null)}
              title={`From ${placement}`}
              placement={placement}
            >
              <p class="m-0">Swipe it back toward the {placement} edge to close it.</p>
            </Drawer>
          </>
        )}
      </For>
    </div>
  )
}

function ScrollableExample() {
  const [state, setState] = createStore({open: false})
  return (
    <div>
      <Button onClick={() => setState('open', true)}>Open the request log</Button>
      <Drawer open={state.open} onOpenChange={(open) => setState('open', open)} title="Request log">
        <ul class="m-0 p-0 list-none flex flex-col gap-2">
          <For each={LOG_LINES}>{(line) => <li>{line}</li>}</For>
        </ul>
      </Drawer>
    </div>
  )
}

function ContainedExample() {
  const [state, setState] = createStore({open: false})
  return (
    <div class="p-4 border border-chat-line rounded-chat-surface-lg bg-chat-panel-sunk h-100 w-90 relative overflow-hidden">
      <Button onClick={() => setState('open', true)}>Open in this box</Button>
      <Drawer
        open={state.open}
        onOpenChange={(open) => setState('open', open)}
        title="Contained drawer"
        snapPoints={['10rem', 1]}
        contained
      >
        <p class="m-0">It sits inside its nearest positioned box, not the viewport.</p>
      </Drawer>
    </div>
  )
}

export const Parts: Story = {
  render: () => <LogDetails />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    const trigger = canvas.getByRole('button', {name: 'Open log details'})

    await userEvent.click(trigger)
    const drawer = await page.findByRole('dialog', {name: 'Log details'})
    await expect(drawer).toHaveAccessibleDescription('The request took 42 ms and returned 200.')
    await waitFor(() => expect(within(drawer).getByRole('button', {name: 'Close'})).toHaveFocus())
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(page.queryByRole('dialog')).toBeNull())
    await expect(trigger).toHaveFocus()

    await userEvent.click(trigger)
    const again = await page.findByRole('dialog', {name: 'Log details'})
    await userEvent.click(within(again).getByRole('button', {name: 'Close'}))
    await waitFor(() => expect(page.queryByRole('dialog')).toBeNull())
    await expect(trigger).toHaveFocus()
  },
}

export const SnapPoints: Story = {
  render: () => <SnapPointsExample />,
}

export const SwipeDirection: Story = {
  render: () => <SwipeDirectionExample />,
}

export const Scrollable: Story = {
  render: () => <ScrollableExample />,
}

export const Contained: Story = {
  render: () => <ContainedExample />,
}
