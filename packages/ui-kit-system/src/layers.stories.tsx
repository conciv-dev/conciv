import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, userEvent, waitFor, within} from 'storybook/test'
import {For, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {Button} from './button.js'
import {Dialog} from './dialog.js'
import {Drawer} from './drawer.js'
import {createListCollection, Select} from './select.js'
import {Tooltip} from './tooltip.js'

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
