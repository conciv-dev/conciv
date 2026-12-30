import X from 'lucide-solid/icons/x'
import {For, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import Minus from 'lucide-solid/icons/minus'
import Maximize2 from 'lucide-solid/icons/maximize-2'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import GripVertical from 'lucide-solid/icons/grip-vertical'
import ArrowDownLeft from 'lucide-solid/icons/arrow-down-left'
import {expect, userEvent, waitFor, within} from 'storybook/test'
import {FloatingPanel, useFloatingPanel} from './floating-panel.js'

const meta: Meta = {title: 'ui-kit-system/FloatingPanel'}
export default meta
type Story = StoryObj

const AXES = ['n', 'e', 'w', 's', 'ne', 'se', 'sw', 'nw'] as const
const FREE_AXES = ['w', 'n', 'nw'] as const
const PREVIEW_MIN = {width: 240, height: 160}
const PREVIEW_MAX = {width: 560, height: 420}
const EDGE: Record<(typeof AXES)[number], string> = {
  n: 'top',
  s: 'bottom',
  e: 'right',
  w: 'left',
  ne: 'top right',
  nw: 'top left',
  se: 'bottom right',
  sw: 'bottom left',
}

function Panel(props: {children?: JSX.Element}) {
  return (
    <FloatingPanel.Positioner>
      <FloatingPanel.Content>
        <FloatingPanel.DragTrigger>
          <FloatingPanel.Header>
            <FloatingPanel.Title>
              <GripVertical class="icon-lg" aria-hidden="true" />
              Floating Panel
            </FloatingPanel.Title>
            <FloatingPanel.Control>
              <FloatingPanel.StageTrigger stage="minimized">
                <Minus aria-hidden="true" />
              </FloatingPanel.StageTrigger>
              <FloatingPanel.StageTrigger stage="maximized">
                <Maximize2 aria-hidden="true" />
              </FloatingPanel.StageTrigger>
              <FloatingPanel.StageTrigger stage="default">
                <ArrowDownLeft aria-hidden="true" />
              </FloatingPanel.StageTrigger>
              <FloatingPanel.CloseTrigger>
                <X aria-hidden="true" />
              </FloatingPanel.CloseTrigger>
            </FloatingPanel.Control>
          </FloatingPanel.Header>
        </FloatingPanel.DragTrigger>
        <FloatingPanel.Body>{props.children ?? <p>Some content</p>}</FloatingPanel.Body>
        <For each={AXES}>
          {(axis) => <FloatingPanel.ResizeTrigger axis={axis} role="separator" aria-label={`Resize ${EDGE[axis]}`} />}
        </For>
      </FloatingPanel.Content>
    </FloatingPanel.Positioner>
  )
}

function Toggle() {
  return <FloatingPanel.Trigger>Toggle Panel</FloatingPanel.Trigger>
}

function BasicExample() {
  return (
    <FloatingPanel.Root>
      <Toggle />
      <Panel />
    </FloatingPanel.Root>
  )
}

function ControlledOpenExample() {
  const [state, setState] = createStore({open: false})
  return (
    <FloatingPanel.Root open={state.open} onOpenChange={(details) => setState('open', details.open)}>
      <Toggle />
      <p>The panel is {state.open ? 'open' : 'closed'}</p>
      <Panel />
    </FloatingPanel.Root>
  )
}

function ControlledPositionExample() {
  const [state, setState] = createStore({position: {x: 200, y: 200}})
  return (
    <FloatingPanel.Root
      position={state.position}
      onPositionChange={(details) => setState('position', details.position)}
    >
      <Toggle />
      <Panel>
        <p>
          At {Math.round(state.position.x)}, {Math.round(state.position.y)}
        </p>
      </Panel>
    </FloatingPanel.Root>
  )
}

function ControlledSizeExample() {
  const [state, setState] = createStore({size: {width: 400, height: 300}})
  return (
    <FloatingPanel.Root size={state.size} onSizeChange={(details) => setState('size', details.size)}>
      <Toggle />
      <Panel>
        <p>
          {Math.round(state.size.width)} by {Math.round(state.size.height)}
        </p>
      </Panel>
    </FloatingPanel.Root>
  )
}

function AnchorPositionExample() {
  return (
    <FloatingPanel.Root
      getAnchorPosition={(details) => {
        if (!details.triggerRect) return {x: 0, y: 0}
        return {
          x: details.triggerRect.x + details.triggerRect.width / 2,
          y: details.triggerRect.y + details.triggerRect.height / 2,
        }
      }}
    >
      <Toggle />
      <Panel />
    </FloatingPanel.Root>
  )
}

function ContextExample() {
  return (
    <FloatingPanel.Root>
      <Toggle />
      <FloatingPanel.Context>
        {(floatingPanel) => <p>floatingPanel is {floatingPanel().open ? 'open' : 'closed'}</p>}
      </FloatingPanel.Context>
      <Panel />
    </FloatingPanel.Root>
  )
}

function LazyMountExample() {
  const [state, setState] = createStore({exits: 0})
  return (
    <FloatingPanel.Root lazyMount onExitComplete={() => setState('exits', (exits) => exits + 1)}>
      <Toggle />
      <p>Exits: {state.exits}</p>
      <Panel />
    </FloatingPanel.Root>
  )
}

function PreviewUseExample() {
  const [state, setState] = createStore({size: {width: 360, height: 240}})
  const panel = useFloatingPanel({
    open: true,
    draggable: false,
    get size() {
      return state.size
    },
    minSize: PREVIEW_MIN,
    maxSize: PREVIEW_MAX,
    onSizeChange: (details) => setState('size', details.size),
  })
  return (
    <div class="flex h-md w-full items-end justify-end relative">
      <section
        aria-label="Chat"
        class="color-base p-4 border border-base rounded-xl bg-base flex flex-col gap-2 shadow-lg relative"
        style={{width: `${panel().size.width}px`, height: `${panel().size.height}px`}}
      >
        <p>
          {Math.round(panel().size.width)} by {Math.round(panel().size.height)}
        </p>
        <FloatingPanel.RootProvider value={panel}>
          <For each={FREE_AXES}>{(axis) => <FloatingPanel.ResizeTrigger axis={axis} />}</For>
        </FloatingPanel.RootProvider>
      </section>
    </div>
  )
}

export const Basic: Story = {
  render: () => <BasicExample />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    const trigger = canvas.getByRole('button', {name: 'Toggle Panel'})

    await userEvent.click(trigger)
    const panel = await page.findByRole('dialog', {name: 'Floating Panel'})
    await expect(panel).toBeVisible()
    const minimize = within(panel).getByRole('button', {name: 'Minimize window'})
    await userEvent.click(minimize)
    const restore = await within(panel).findByRole('button', {name: 'Restore window'})
    await expect(minimize).not.toBeVisible()
    await userEvent.click(restore)
    await waitFor(() => expect(minimize).toBeVisible())
    await expect(restore).not.toBeVisible()
    await userEvent.click(within(panel).getByRole('button', {name: 'Close Window'}))
    await waitFor(() => expect(page.queryByRole('dialog', {name: 'Floating Panel'})).toBeNull())
    await expect(panel).not.toBeVisible()
  },
}

export const ControlledOpen: Story = {
  render: () => <ControlledOpenExample />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)

    await expect(canvas.getByText('The panel is closed')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', {name: 'Toggle Panel'}))
    await expect(await canvas.findByText('The panel is open')).toBeVisible()
    const panel = await page.findByRole('dialog', {name: 'Floating Panel'})
    await userEvent.click(within(panel).getByRole('button', {name: 'Close Window'}))
    await expect(await canvas.findByText('The panel is closed')).toBeVisible()
  },
}

export const ControlledPosition: Story = {
  render: () => <ControlledPositionExample />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.click(canvas.getByRole('button', {name: 'Toggle Panel'}))
    const panel = await page.findByRole('dialog', {name: 'Floating Panel'})
    await expect(within(panel).getByText('At 200, 200')).toBeVisible()
    const grip = within(panel).getByText('Floating Panel')
    await userEvent.pointer([
      {keys: '[MouseLeft>]', target: grip, coords: {clientX: 300, clientY: 260}},
      {target: grip, coords: {clientX: 330, clientY: 280}},
      {target: grip, coords: {clientX: 360, clientY: 300}},
      {keys: '[/MouseLeft]', target: grip},
    ])
    await expect(await within(panel).findByText('At 260, 240')).toBeVisible()
  },
}

export const ControlledSize: Story = {
  render: () => <ControlledSizeExample />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.click(canvas.getByRole('button', {name: 'Toggle Panel'}))
    const panel = await page.findByRole('dialog', {name: 'Floating Panel'})
    await expect(within(panel).getByText('400 by 300')).toBeVisible()
    await userEvent.click(within(panel).getByRole('button', {name: 'Maximize window'}))
    await waitFor(() => expect(within(panel).queryByText('400 by 300')).toBeNull())
    await userEvent.click(within(panel).getByRole('button', {name: 'Restore window'}))
    await expect(await within(panel).findByText('400 by 300')).toBeVisible()
    const handle = within(panel).getByRole('separator', {name: 'Resize bottom right'})
    await userEvent.pointer([
      {keys: '[MouseLeft>]', target: handle, coords: {clientX: 500, clientY: 400}},
      {target: handle, coords: {clientX: 530, clientY: 420}},
      {target: handle, coords: {clientX: 560, clientY: 440}},
      {keys: '[/MouseLeft]', target: handle},
    ])
    await expect(await within(panel).findByText('460 by 340')).toBeVisible()
  },
}

export const AnchorPosition: Story = {render: () => <AnchorPositionExample />}

export const Context: Story = {
  render: () => <ContextExample />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)

    await expect(canvas.getByText('floatingPanel is closed')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', {name: 'Toggle Panel'}))
    await expect(await canvas.findByText('floatingPanel is open')).toBeVisible()
  },
}

export const LazyMount: Story = {
  render: () => <LazyMountExample />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)

    await expect(page.queryByRole('dialog', {name: 'Floating Panel'})).toBeNull()
    await userEvent.click(canvas.getByRole('button', {name: 'Toggle Panel'}))
    const panel = await page.findByRole('dialog', {name: 'Floating Panel'})
    await userEvent.click(within(panel).getByRole('button', {name: 'Close Window'}))
    await expect(await canvas.findByText('Exits: 1')).toBeVisible()
  },
}

export const PreviewUse: Story = {
  render: () => <PreviewUseExample />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)

    await expect(canvas.getByRole('region', {name: 'Chat'})).toBeVisible()
    await expect(canvas.getByText('360 by 240')).toBeVisible()
  },
}
