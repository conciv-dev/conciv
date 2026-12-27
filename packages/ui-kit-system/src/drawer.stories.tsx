import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import {For, Show, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {Button} from './button.js'
import {Drawer, useDrawer} from './drawer.js'
import {TextField} from './text-field.js'

const meta: Meta = {title: 'ui-kit-system/Drawer'}
export default meta
type Story = StoryObj

const ROW = 'flex flex-wrap items-center gap-1.5'
const ITEM = 'shrink-0 flex items-center justify-center h-12 rounded-lg border border-base bg-hover'
const PLACEMENTS = ['bottom', 'top', 'start', 'end'] as const
const USERS = [
  {id: '1', name: 'Alice Johnson', email: 'alice@example.com'},
  {id: '2', name: 'Bob Smith', email: 'bob@example.com'},
  {id: '3', name: 'Carol Davis', email: 'carol@example.com'},
]

type SheetProps = {title: string; draggable?: boolean; contained?: boolean; class?: string; children?: JSX.Element}

function SheetParts(props: SheetProps) {
  return (
    <>
      <Drawer.Backdrop contained={props.contained} />
      <Drawer.Positioner contained={props.contained}>
        <Drawer.Content draggable={props.draggable} class={props.class}>
          <Drawer.Grabber>
            <Drawer.GrabberIndicator />
          </Drawer.Grabber>
          <Drawer.Header>
            <Drawer.Title>{props.title}</Drawer.Title>
            <Drawer.CloseTrigger />
          </Drawer.Header>
          <Drawer.Body>{props.children}</Drawer.Body>
        </Drawer.Content>
      </Drawer.Positioner>
    </>
  )
}

function Sheet(props: SheetProps) {
  return (
    <Drawer.Portal>
      <SheetParts {...props} />
    </Drawer.Portal>
  )
}

function Opener(props: {label: string}) {
  return <Drawer.Trigger asChild={(triggerProps) => <Button {...triggerProps()}>{props.label}</Button>} />
}

function BasicExample() {
  return (
    <Drawer.Root lazyMount unmountOnExit>
      <Opener label="Open" />
      <Sheet title="Drawer Title">
        <Drawer.Description>This is the content of the drawer.</Drawer.Description>
      </Sheet>
    </Drawer.Root>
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
              Open {placement}
            </Button>
            <Drawer
              open={state.open === placement}
              onOpenChange={(open) => setState('open', open ? placement : null)}
              title={`${placement} drawer`}
              placement={placement}
            >
              <p class="m-0">This drawer slides in from the {placement} side.</p>
            </Drawer>
          </>
        )}
      </For>
    </div>
  )
}

function SnapPointsExample() {
  return (
    <Drawer.Root snapPoints={[0.25, 0.5, 1]} defaultSnapPoint={0.5} lazyMount unmountOnExit>
      <Opener label="Open" />
      <Sheet title="Drawer with Snap Points">
        <p class="m-0">This drawer has multiple snap points at 25%, 50%, and 100% of the viewport height.</p>
        <p>Drag the grabber to snap between different heights, or swipe to dismiss.</p>
      </Sheet>
    </Drawer.Root>
  )
}

function ModalExample() {
  return (
    <Drawer.Root modal lazyMount unmountOnExit>
      <Opener label="Open" />
      <Sheet title="Modal Drawer" />
    </Drawer.Root>
  )
}

function ControlledExample() {
  const [state, setState] = createStore({open: false})
  return (
    <div>
      <Button onClick={() => setState('open', (open) => !open)}>{state.open ? 'Close' : 'Open'} Drawer</Button>
      <Drawer.Root open={state.open} onOpenChange={(details) => setState('open', details.open)} lazyMount unmountOnExit>
        <Sheet title="Controlled Drawer">
          <p class="m-0">This drawer is controlled via state.</p>
        </Sheet>
      </Drawer.Root>
    </div>
  )
}

function ScrollableExample() {
  return (
    <Drawer.Root lazyMount unmountOnExit>
      <Opener label="Open" />
      <Sheet title="Scrollable Drawer">
        <div class="flex flex-col gap-2">
          <For each={Array.from({length: 50}, (_, index) => index + 1)}>
            {(item) => <div class={ITEM}>Item {item}</div>}
          </For>
        </div>
      </Sheet>
    </Drawer.Root>
  )
}

function NoDragAreaExample() {
  return (
    <Drawer.Root lazyMount unmountOnExit>
      <Opener label="Open" />
      <Sheet title="Drawer Title">
        <p class="m-0" data-no-drag>
          This is the no drag area of the drawer.
        </p>
      </Sheet>
    </Drawer.Root>
  )
}

function NonDraggableExample() {
  return (
    <Drawer.Root lazyMount unmountOnExit>
      <Opener label="Open" />
      <Sheet title="Drawer Title" draggable={false}>
        <p class="m-0">This is the content of the drawer.</p>
      </Sheet>
    </Drawer.Root>
  )
}

function IndentBackgroundExample() {
  return (
    <div class="border border-base rounded-xl max-w-md min-h-xs w-full relative overflow-hidden">
      <Drawer.Stack>
        <Drawer.IndentBackground />
        <Drawer.Indent class="flex min-h-xs items-center justify-center">
          <Drawer.Root lazyMount unmountOnExit>
            <Opener label="Open Drawer" />
            <SheetParts
              title="Stacked Drawer"
              contained
              class="data-[swipe-direction=down]:h-auto data-[swipe-direction=down]:max-h-[85%]"
            >
              <p class="m-0">This drawer uses indent background and indent effects when swiped.</p>
            </SheetParts>
          </Drawer.Root>
        </Drawer.Indent>
      </Drawer.Stack>
    </div>
  )
}

function MultipleTriggersExample() {
  const [state, setState] = createStore<{user: (typeof USERS)[number] | undefined}>({user: undefined})
  return (
    <Drawer.Root
      swipeDirection="end"
      onTriggerValueChange={(details) =>
        setState(
          'user',
          USERS.find((user) => user.id === details.value),
        )
      }
      lazyMount
      unmountOnExit
    >
      <div class={ROW}>
        <For each={USERS}>
          {(user) => (
            <Drawer.Trigger
              value={user.id}
              asChild={(triggerProps) => (
                <Button {...triggerProps()} variant="outline">
                  Edit {user.name}
                </Button>
              )}
            />
          )}
        </For>
      </div>
      <Sheet title="Edit User">
        <Show when={state.user}>
          {(user) => (
            <div class="flex flex-col gap-3">
              <TextField label="Name" value={user().name} />
              <TextField label="Email" value={user().email} />
              <Drawer.Context>
                {(drawer) => (
                  <div class={ROW}>
                    <Button variant="outline" onClick={() => drawer().setOpen(false)}>
                      Cancel
                    </Button>
                    <Button onClick={() => drawer().setOpen(false)}>Save Changes</Button>
                  </div>
                )}
              </Drawer.Context>
            </div>
          )}
        </Show>
      </Sheet>
    </Drawer.Root>
  )
}

function RootProviderExample() {
  const drawer = useDrawer({defaultSnapPoint: 0.5, snapPoints: [0.25, 0.5, 1]})
  return (
    <div class="flex flex-col gap-2">
      <div class={ROW}>
        <Button onClick={() => drawer().setOpen(true)}>Open via API</Button>
        <Button variant="outline" onClick={() => drawer().setSnapPoint(0.25)}>
          Set to 25%
        </Button>
        <Button variant="outline" onClick={() => drawer().setSnapPoint(1)}>
          Set to 100%
        </Button>
      </div>
      <Drawer.RootProvider value={drawer} lazyMount unmountOnExit>
        <Sheet title="Drawer with RootProvider">
          <p class="m-0">This drawer is controlled via the useDrawer hook and RootProvider.</p>
          <p>Active snap point: {drawer().snapPoint}</p>
        </Sheet>
      </Drawer.RootProvider>
    </div>
  )
}

function ReadyMadeExample() {
  const [state, setState] = createStore({open: false})
  return (
    <div>
      <Button onClick={() => setState('open', true)}>Open ready-made drawer</Button>
      <Drawer open={state.open} onOpenChange={(open) => setState('open', open)} title="Log details">
        <p class="m-0">The request took 42 ms and returned 200.</p>
      </Drawer>
    </div>
  )
}

function ContainedExample() {
  const [state, setState] = createStore({open: false, user: USERS[0], pinned: false})
  let list: HTMLUListElement | undefined
  const show = (user: (typeof USERS)[number]) => setState({open: true, user})
  return (
    <div class="p-4 border border-base rounded-xl bg-base flex flex-col gap-2 h-sm w-sm relative overflow-hidden">
      <p class="m-0">Pick a teammate to read their details.</p>
      <ul
        ref={(node) => {
          list = node
        }}
        aria-label="Team"
        class="m-0 p-0 list-none flex flex-col gap-2 items-start"
      >
        <For each={USERS}>
          {(user) => (
            <li>
              <Button variant="outline" onClick={() => show(user)}>
                {user.name}
              </Button>
            </li>
          )}
        </For>
      </ul>
      <Drawer
        open={state.open}
        onOpenChange={(open) => setState('open', open)}
        onInteractOutside={(event) => {
          if (event.detail.target instanceof Node && list?.contains(event.detail.target)) event.preventDefault()
        }}
        title="Teammate"
        actions={
          <Button size="sm" variant="ghost" onClick={() => setState('pinned', !state.pinned)}>
            {state.pinned ? 'Unpin' : 'Pin'}
          </Button>
        }
        snapPoints={['10rem', 1]}
        modal={false}
        trapFocus
        contained
      >
        <p class="m-0">{state.user?.email}</p>
      </Drawer>
    </div>
  )
}

function RunStepsExample() {
  const [state, setState] = createStore({steps: [] as string[]})
  const runStep = () => setState('steps', state.steps.length, `Step ${state.steps.length + 1}`)
  return (
    <div class="p-4 border border-base rounded-xl bg-base flex flex-col gap-2 h-sm w-sm relative overflow-hidden">
      <Button onClick={runStep}>Run a step</Button>
      <Drawer
        open={state.steps.length > 0}
        onOpenChange={(open) => {
          if (!open) setState('steps', [])
        }}
        title="Run steps"
        snapPoints={['10rem', 1]}
        modal={false}
        contained
      >
        <ol aria-label="Steps" class="m-0">
          <For each={state.steps}>{(step) => <li>{step}</li>}</For>
        </ol>
        <Button variant="outline" onClick={runStep}>
          Run another step
        </Button>
      </Drawer>
    </div>
  )
}

export const Basic: Story = {
  render: () => <BasicExample />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    const trigger = canvas.getByRole('button', {name: 'Open'})

    await userEvent.click(trigger)
    const drawer = await page.findByRole('dialog', {name: 'Drawer Title'})
    await expect(drawer).toHaveAccessibleDescription('This is the content of the drawer.')
    await waitFor(() => expect(within(drawer).getByRole('button', {name: 'Close'})).toHaveFocus())
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(page.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(trigger).toHaveFocus())

    await userEvent.click(trigger)
    const again = await page.findByRole('dialog', {name: 'Drawer Title'})
    await userEvent.click(within(again).getByRole('button', {name: 'Close'}))
    await waitFor(() => expect(page.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(trigger).toHaveFocus())
  },
}

export const SwipeDirection: Story = {render: () => <SwipeDirectionExample />}

export const SnapPoints: Story = {render: () => <SnapPointsExample />}

export const Modal: Story = {render: () => <ModalExample />}

export const Controlled: Story = {render: () => <ControlledExample />}

export const Scrollable: Story = {render: () => <ScrollableExample />}

export const NoDragArea: Story = {render: () => <NoDragAreaExample />}

export const NonDraggable: Story = {render: () => <NonDraggableExample />}

export const IndentBackground: Story = {render: () => <IndentBackgroundExample />}

export const MultipleTriggers: Story = {render: () => <MultipleTriggersExample />}

export const RootProvider: Story = {render: () => <RootProviderExample />}

export const ReadyMade: Story = {render: () => <ReadyMadeExample />}

export const Contained: Story = {
  render: () => <ContainedExample />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const team = within(canvas.getByRole('list', {name: 'Team'}))
    const alice = team.getByRole('button', {name: 'Alice Johnson'})
    await userEvent.click(alice)
    const drawer = await canvas.findByRole('dialog', {name: 'Teammate'})
    await expect(within(drawer).getByText('alice@example.com')).toBeVisible()
    await userEvent.click(within(drawer).getByRole('button', {name: 'Pin'}))
    await expect(within(drawer).getByRole('button', {name: 'Unpin'})).toBeVisible()
    await userEvent.click(team.getByRole('button', {name: 'Bob Smith'}))
    await expect(await within(drawer).findByText('bob@example.com')).toBeVisible()
    await expect(canvas.getByRole('dialog', {name: 'Teammate'})).toBe(drawer)
    await userEvent.click(canvas.getByText('Pick a teammate to read their details.'))
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(alice).toHaveFocus())
    await userEvent.click(team.getByRole('button', {name: 'Carol Davis'}))
    await expect(await canvas.findByText('carol@example.com')).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(team.getByRole('button', {name: 'Carol Davis'})).toHaveFocus())
  },
}

export const ContainedKeepsSnapPoint: Story = {
  render: () => <RunStepsExample />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', {name: 'Run a step'}))
    const drawer = await canvas.findByRole('dialog', {name: 'Run steps'})
    await expect(drawer).not.toHaveAttribute('data-expanded')
    await userEvent.pointer([
      {keys: '[MouseLeft>]', target: drawer, coords: {clientX: 120, clientY: 360}},
      {target: drawer, coords: {clientX: 120, clientY: 300}},
      {target: drawer, coords: {clientX: 120, clientY: 200}},
      {target: drawer, coords: {clientX: 120, clientY: 100}},
      {keys: '[/MouseLeft]', target: drawer},
    ])
    await waitFor(() => expect(drawer).toHaveAttribute('data-expanded'))
    await userEvent.click(within(drawer).getByRole('button', {name: 'Run another step'}))
    await expect(await within(drawer).findByText('Step 2')).toBeVisible()
    await expect(drawer).toHaveAttribute('data-expanded')
  },
}
