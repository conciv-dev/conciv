import {Menu} from './menu.js'
import {Button} from './button.js'
import {Dialog} from './dialog.js'
import {Drawer} from './drawer.js'
import {Popover} from './popover.js'
import {Tooltip} from './tooltip.js'
import {Combobox} from './combobox.js'
import {For, type JSX} from 'solid-js'
import {HoverCard} from './hover-card.js'
import {createStore} from 'solid-js/store'
import {ColorPicker} from './color-picker.js'
import {useFilter} from '@ark-ui/solid/locale'
import {FloatingPanel} from './floating-panel.js'
import {createListCollection, Select} from './select.js'
import {useListCollection} from '@ark-ui/solid/combobox'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, userEvent, waitFor, within} from 'storybook/test'

const meta: Meta = {title: 'ui-kit-system/Layers'}
export default meta
type Story = StoryObj

const SIZES = [
  {value: 'small', label: 'Small'},
  {value: 'medium', label: 'Medium'},
  {value: 'large', label: 'Large'},
]

function statedLayer(element: Element): string | null {
  return element.closest('[data-layer]')?.getAttribute('data-layer') ?? null
}

function Popups(): JSX.Element {
  return (
    <div class="flex gap-2 items-center">
      <Tooltip.Root openDelay={0}>
        <Tooltip.Trigger asChild={(triggerProps) => <Button {...triggerProps()}>Explain</Button>} />
        <Tooltip.Content>Layers sit by purpose</Tooltip.Content>
      </Tooltip.Root>
      <Select.Root collection={createListCollection({items: SIZES})} class="min-w-32">
        <Select.Control>
          <Select.Trigger aria-label="Size">
            <Select.ValueText placeholder="Size" />
          </Select.Trigger>
        </Select.Control>
        <Select.Positioner>
          <Select.Content>
            <For each={SIZES}>
              {(item) => (
                <Select.Item item={item}>
                  <Select.ItemText>{item.label}</Select.ItemText>
                </Select.Item>
              )}
            </For>
          </Select.Content>
        </Select.Positioner>
        <Select.HiddenSelect />
      </Select.Root>
    </div>
  )
}

function LayersExample(): JSX.Element {
  const [open, setOpen] = createStore({dialog: false, drawer: false})
  return (
    <div class="flex gap-2">
      <Button onClick={() => setOpen('dialog', true)}>Open dialog</Button>
      <Button onClick={() => setOpen('drawer', true)}>Open drawer</Button>
      <Dialog
        open={open.dialog}
        onOpenChange={(next) => setOpen('dialog', next)}
        title="Dialog layers"
        dismissable
        footer={
          <Button variant="ghost" onClick={() => setOpen('dialog', false)}>
            Done
          </Button>
        }
      >
        <Popups />
      </Dialog>
      <Drawer open={open.drawer} onOpenChange={(next) => setOpen('drawer', next)} title="Drawer layers">
        <Popups />
      </Drawer>
    </div>
  )
}

async function checkPopups(options: {host: HTMLElement; layer: string}): Promise<void> {
  const {host, layer} = options
  const page = within(host.ownerDocument.body)
  await expect(statedLayer(host)).toBe(layer)
  await userEvent.hover(within(host).getByRole('button', {name: 'Explain'}))
  const tip = await page.findByText('Layers sit by purpose')
  await expect(tip).toBeVisible()
  await expect(statedLayer(tip)).toBe('tooltip')
  await userEvent.hover(within(host).getByRole('combobox', {name: 'Size'}))
  await userEvent.click(within(host).getByRole('combobox', {name: 'Size'}))
  const listbox = await page.findByRole('listbox')
  await expect(listbox).toBeVisible()
  await expect(statedLayer(listbox)).toBe('dropdown')
  const medium = within(listbox).getByRole('option', {name: 'Medium'})
  await expect(medium).toBeVisible()
  await userEvent.click(medium)
  await waitFor(() => expect(page.queryByRole('listbox')).toBeNull())
}

export const PopupsOverDialogAndDrawer: Story = {
  render: () => <LayersExample />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.click(canvas.getByRole('button', {name: 'Open dialog'}))
    const dialog = await page.findByRole('dialog', {name: 'Dialog layers'})
    await checkPopups({host: dialog, layer: 'modal'})
    await userEvent.click(within(dialog).getByRole('button', {name: 'Done'}))
    await waitFor(() => expect(page.queryByRole('dialog', {name: 'Dialog layers'})).toBeNull())

    await userEvent.click(canvas.getByRole('button', {name: 'Open drawer'}))
    const drawer = await page.findByRole('dialog', {name: 'Drawer layers'})
    await checkPopups({host: drawer, layer: 'drawer'})
  },
}

const MODELS = [
  {value: 'opus', label: 'Claude Opus'},
  {value: 'sonnet', label: 'Claude Sonnet'},
]

const TURN = 'flex gap-2 items-center p-2 bg-base color-base rounded-lg'
const SHIFTED: JSX.CSSProperties = {transform: 'translateY(0px)'}
const LINK = 'color-base underline cursor-pointer'
const COMBO_CONTENT = 'p-1 w-3xs flex flex-col z-dropdown rounded-lg bg-base border border-strong shadow-lg'
const COMBO_ITEM = 'flex items-center py-1.5 px-2 rounded-md color-base cursor-pointer data-highlighted:bg-active'
const COMBO_INPUT = 'h-8 w-3xs px-3 rounded-lg bg-hover border border-control color-base font-sans'

function Surfaces(): JSX.Element {
  const filter = useFilter({sensitivity: 'base'})
  const models = useListCollection({initialItems: MODELS, filter: filter().contains})
  const [accent, setAccent] = createStore({value: ''})
  return (
    <>
      <Menu.Root positioning={{placement: 'bottom-start'}}>
        <Menu.Trigger class={LINK}>Actions</Menu.Trigger>
        <Menu.Positioner>
          <Menu.Content>
            <Menu.Item value="rename">Rename</Menu.Item>
            <Menu.Item value="archive">Archive</Menu.Item>
          </Menu.Content>
        </Menu.Positioner>
      </Menu.Root>
      <Popover.Root positioning={{placement: 'bottom-start'}}>
        <Popover.Trigger class={LINK}>Assistant</Popover.Trigger>
        <Popover.Positioner>
          <Popover.Content class="p-4 w-56" aria-label="Assistant">
            Ask anything about the running app.
          </Popover.Content>
        </Popover.Positioner>
      </Popover.Root>
      <Select.Root collection={createListCollection({items: SIZES})} class="min-w-32">
        <Select.Control>
          <Select.Trigger aria-label="Size">
            <Select.ValueText placeholder="Size" />
          </Select.Trigger>
        </Select.Control>
        <Select.Positioner>
          <Select.Content aria-label="Size">
            <For each={SIZES}>
              {(item) => (
                <Select.Item item={item}>
                  <Select.ItemText>{item.label}</Select.ItemText>
                </Select.Item>
              )}
            </For>
          </Select.Content>
        </Select.Positioner>
        <Select.HiddenSelect />
      </Select.Root>
      <Combobox.Root
        openOnClick
        collection={models.collection()}
        onInputValueChange={(details) => models.filter(details.inputValue)}
      >
        <Combobox.Control>
          <Combobox.Input class={COMBO_INPUT} placeholder="Pick a model" />
        </Combobox.Control>
        <Combobox.Positioner>
          <Combobox.Content class={COMBO_CONTENT} aria-label="Models">
            <For each={models.collection().items}>
              {(item) => (
                <Combobox.Item item={item} class={COMBO_ITEM}>
                  <Combobox.ItemText>{item.label}</Combobox.ItemText>
                </Combobox.Item>
              )}
            </For>
          </Combobox.Content>
        </Combobox.Positioner>
      </Combobox.Root>
      <HoverCard.Root positioning={{placement: 'bottom-start'}}>
        <HoverCard.Trigger class={LINK}>Usage</HoverCard.Trigger>
        <HoverCard.Content aria-label="Usage" role="group">
          <p class="p-3">42% of the window used this turn.</p>
        </HoverCard.Content>
      </HoverCard.Root>
      <ColorPicker value={accent.value} onValueChange={(value) => setAccent('value', value)} />
      <FloatingPanel.Root>
        <FloatingPanel.Trigger class={LINK}>Logs</FloatingPanel.Trigger>
        <FloatingPanel.Positioner>
          <FloatingPanel.Content>
            <FloatingPanel.DragTrigger>
              <FloatingPanel.Header>
                <FloatingPanel.Title>Logs</FloatingPanel.Title>
                <FloatingPanel.Control>
                  <FloatingPanel.CloseTrigger aria-label="Close logs">&times;</FloatingPanel.CloseTrigger>
                </FloatingPanel.Control>
              </FloatingPanel.Header>
            </FloatingPanel.DragTrigger>
            <FloatingPanel.Body>Every line this turn wrote.</FloatingPanel.Body>
          </FloatingPanel.Content>
        </FloatingPanel.Positioner>
      </FloatingPanel.Root>
    </>
  )
}

export const SurfacesLeaveATransformedTurn: Story = {
  parameters: {layout: 'fullscreen'},
  render: () => (
    <ul class="p-6 flex flex-col gap-2">
      <li class={TURN} style={SHIFTED}>
        <Surfaces />
      </li>
      <li class={TURN} style={SHIFTED}>
        The next turn paints over anything left inside the turn above it.
      </li>
    </ul>
  ),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    const [turn] = canvas.getAllByRole('listitem')
    if (!turn) throw new Error('the story renders no turn')

    const leftTheTurn = async (surface: HTMLElement) => {
      await waitFor(() => expect(surface).toBeVisible())
      await expect(turn).not.toContainElement(surface)
    }

    await userEvent.click(canvas.getByRole('button', {name: 'Actions'}))
    await leftTheTurn(await page.findByRole('menu'))
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(page.queryByRole('menu')).toBeNull())

    await userEvent.click(canvas.getByRole('button', {name: 'Assistant'}))
    await leftTheTurn(await page.findByRole('dialog', {name: 'Assistant'}))
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(page.queryByRole('dialog', {name: 'Assistant'})).toBeNull())

    await userEvent.click(canvas.getByRole('combobox', {name: 'Size'}))
    await leftTheTurn(await page.findByRole('listbox', {name: 'Size'}))
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(page.queryByRole('listbox', {name: 'Size'})).toBeNull())

    await userEvent.click(canvas.getByPlaceholderText('Pick a model'))
    await leftTheTurn(await page.findByRole('listbox', {name: 'Models'}))
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(page.queryByRole('listbox', {name: 'Models'})).toBeNull())

    await userEvent.click(canvas.getByRole('button', {name: /select color/}))
    await leftTheTurn(await page.findByRole('dialog'))
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(page.queryByRole('dialog')).toBeNull())

    await userEvent.hover(canvas.getByRole('button', {name: 'Usage'}))
    await leftTheTurn(await page.findByRole('group', {name: 'Usage'}))

    await userEvent.click(canvas.getByRole('button', {name: 'Logs'}))
    await leftTheTurn(await page.findByRole('dialog', {name: 'Logs'}))
  },
}
