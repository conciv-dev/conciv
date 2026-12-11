import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import {For, Match, Switch, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {Button} from './button.js'
import {Dialog} from './dialog.js'
import {Drawer} from './drawer.js'
import {createListCollection, Select} from './select.js'
import {Toast, createToaster, type ToasterInstance} from './toast.js'
import {Tooltip} from './tooltip.js'

const meta: Meta = {title: 'ui-kit-system/Layers'}
export default meta
type Story = StoryObj

type Surface = 'none' | 'dialog' | 'drawer'

const LANGUAGES = createListCollection({
  items: [
    {value: 'en', label: 'English'},
    {value: 'fr', label: 'French'},
  ],
})

function Controls(props: {saved: string; toaster: ToasterInstance; done: () => void}): JSX.Element {
  return (
    <div class="flex gap-2 items-end">
      <Button onClick={() => props.toaster.create({title: props.saved, type: 'info', duration: Infinity})}>Save</Button>
      <Tooltip.Root openDelay={0} closeDelay={0} interactive>
        <Tooltip.Trigger>Reload</Tooltip.Trigger>
        <Tooltip.Positioner>
          <Tooltip.Content>Regenerate this response</Tooltip.Content>
        </Tooltip.Positioner>
      </Tooltip.Root>
      <Select.Root collection={LANGUAGES}>
        <Select.Label>Language</Select.Label>
        <Select.Control>
          <Select.Trigger>
            <Select.ValueText placeholder="Choose one" />
          </Select.Trigger>
        </Select.Control>
        <Select.Positioner>
          <Select.Content>
            <For each={LANGUAGES.items}>
              {(item) => (
                <Select.Item item={item}>
                  <Select.ItemText>{item.label}</Select.ItemText>
                </Select.Item>
              )}
            </For>
          </Select.Content>
        </Select.Positioner>
      </Select.Root>
      <Button variant="ghost" onClick={() => props.done()}>
        Done
      </Button>
    </div>
  )
}

function OverModals() {
  const [state, setState] = createStore<{surface: Surface}>({surface: 'none'})
  const toaster = createToaster({placement: 'bottom-end'})
  const done = () => setState('surface', 'none')
  const doneWhenClosed = (open: boolean) => {
    if (!open) done()
  }
  return (
    <div class="flex gap-2">
      <Button onClick={() => setState('surface', 'dialog')}>Open settings</Button>
      <Button onClick={() => setState('surface', 'drawer')}>Open run output</Button>
      <Switch>
        <Match when={state.surface === 'dialog'}>
          <Dialog title="Settings" open onOpenChange={doneWhenClosed}>
            <Controls saved="Settings saved" toaster={toaster} done={done} />
          </Dialog>
        </Match>
        <Match when={state.surface === 'drawer'}>
          <Drawer title="Run output" open onOpenChange={doneWhenClosed}>
            <Controls saved="Run output saved" toaster={toaster} done={done} />
          </Drawer>
        </Match>
      </Switch>
      <Toast.Toaster toaster={toaster} />
    </div>
  )
}

function paintsOnTop(element: Element): boolean {
  const {left, top, width, height} = element.getBoundingClientRect()
  return element.contains(element.ownerDocument.elementFromPoint(left + width / 2, top + height / 2))
}

async function openEveryLayer(surface: HTMLElement, saved: string): Promise<void> {
  const page = within(surface.ownerDocument.body)
  const inside = within(surface)
  await userEvent.click(inside.getByRole('button', {name: 'Save'}))
  const toast = await page.findByText(saved)
  await userEvent.click(inside.getByRole('combobox', {name: 'Language'}))
  const menu = await page.findByRole('listbox', {name: 'Language'})
  await userEvent.hover(inside.getByRole('button', {name: 'Reload'}))
  const tooltip = await page.findByRole('tooltip', {name: 'Regenerate this response', hidden: true})
  await waitFor(() =>
    expect({menu: paintsOnTop(menu), tooltip: paintsOnTop(tooltip), toast: paintsOnTop(toast)}).toEqual({
      menu: true,
      tooltip: true,
      toast: true,
    }),
  )
}

export const OverDialogAndDrawer: Story = {
  render: () => <OverModals />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.click(canvas.getByRole('button', {name: 'Open settings'}))
    const dialog = await page.findByRole('dialog', {name: 'Settings'})
    await openEveryLayer(dialog, 'Settings saved')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(page.queryByRole('listbox', {name: 'Language'})).toBeNull())
    await userEvent.click(within(dialog).getByRole('button', {name: 'Done'}))
    await waitFor(() => expect(page.queryByRole('dialog', {name: 'Settings'})).toBeNull())

    await userEvent.click(canvas.getByRole('button', {name: 'Open run output'}))
    const drawer = await page.findByRole('dialog', {name: 'Run output'})
    await openEveryLayer(drawer, 'Run output saved')
  },
}
