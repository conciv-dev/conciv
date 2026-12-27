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

function hitsAtCentre(element: Element): boolean {
  // oxlint-disable-next-line conciv/no-geometry-in-tests -- which layer is on top at a point is what the z ladder decides, and only hit testing can ask it
  const {left, top, width, height} = element.getBoundingClientRect()
  // oxlint-disable-next-line conciv/no-geometry-in-tests -- as above: the stacking order is the behaviour under test
  return element.contains(element.ownerDocument.elementFromPoint(left + width / 2, top + height / 2))
}

function hitsAtCentreWithPointerEvents(element: HTMLElement): boolean {
  const document = element.ownerDocument
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(
    '[data-scope="tooltip"][data-part="positioner"], [data-scope="tooltip"][data-part="positioner"] * { pointer-events: auto !important; }',
  )
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
  const hit = hitsAtCentre(element)
  document.adoptedStyleSheets = document.adoptedStyleSheets.filter((adopted) => adopted !== sheet)
  return hit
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

async function checkPopups(layer: HTMLElement): Promise<void> {
  const page = within(layer.ownerDocument.body)
  await userEvent.hover(within(layer).getByRole('button', {name: 'Explain'}))
  await waitFor(() => expect(page.getByText('Layers sit by purpose')).toBeVisible())
  await waitFor(() => expect(hitsAtCentreWithPointerEvents(page.getByText('Layers sit by purpose'))).toBe(true))
  await userEvent.hover(within(layer).getByRole('combobox', {name: 'Size'}))
  await userEvent.click(within(layer).getByRole('combobox', {name: 'Size'}))
  const listbox = await page.findByRole('listbox')
  await waitFor(() => expect(hitsAtCentre(listbox)).toBe(true))
  await waitFor(() => expect(hitsAtCentre(within(listbox).getByRole('option', {name: 'Medium'}))).toBe(true))
  await userEvent.click(within(listbox).getByRole('option', {name: 'Medium'}))
  await waitFor(() => expect(page.queryByRole('listbox')).toBeNull())
}

export const PopupsOverDialogAndDrawer: Story = {
  render: () => <LayersExample />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.click(canvas.getByRole('button', {name: 'Open dialog'}))
    const dialog = await page.findByRole('dialog', {name: 'Dialog layers'})
    await checkPopups(dialog)
    await userEvent.click(within(dialog).getByRole('button', {name: 'Done'}))
    await waitFor(() => expect(page.queryByRole('dialog', {name: 'Dialog layers'})).toBeNull())

    await userEvent.click(canvas.getByRole('button', {name: 'Open drawer'}))
    const drawer = await page.findByRole('dialog', {name: 'Drawer layers'})
    await checkPopups(drawer)
  },
}
