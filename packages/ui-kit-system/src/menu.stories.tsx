import {For, createSignal} from 'solid-js'
import {createStore} from 'solid-js/store'
import Check from 'lucide-solid/icons/check'
import PanelBottom from 'lucide-solid/icons/panel-bottom'
import PanelTop from 'lucide-solid/icons/panel-top'
import PictureInPicture2 from 'lucide-solid/icons/picture-in-picture-2'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import {Menu} from './menu.js'

const meta: Meta = {title: 'ui-kit-system/Menu'}
export default meta
type Story = StoryObj

export const Default: Story = {
  render: () => {
    const [picked, setPicked] = createSignal('')
    return (
      <div>
        <Menu.Root onSelect={(details) => setPicked(details.value)}>
          <Menu.Trigger class="color-base underline cursor-pointer">Actions</Menu.Trigger>
          <Menu.Positioner>
            <Menu.Content>
              <Menu.Item value="rename">Rename</Menu.Item>
              <Menu.Item value="archive">Archive</Menu.Item>
              <Menu.Separator />
              <Menu.Item value="delete">Delete</Menu.Item>
            </Menu.Content>
          </Menu.Positioner>
        </Menu.Root>
        <div>Picked: {picked()}</div>
      </div>
    )
  },
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByText('Actions'))
    await waitFor(() => expect(c.getByText('Archive')).toBeVisible())
    await userEvent.click(c.getByText('Archive'))
    await waitFor(() => expect(c.getByText(/Picked: archive/)).toBeVisible())
  },
}

const PLACES = [
  {value: 'float', label: 'Floating', icon: PictureInPicture2},
  {value: 'top', label: 'Top', icon: PanelTop},
  {value: 'bottom', label: 'Bottom', icon: PanelBottom},
]

export const CheckableRows: Story = {
  render: () => {
    const [state, setState] = createStore({place: 'float', grid: true, snap: false})
    return (
      <Menu.Root>
        <Menu.Trigger class="color-base underline cursor-pointer">Layout</Menu.Trigger>
        <Menu.Positioner>
          <Menu.Content>
            <Menu.RadioItemGroup value={state.place} onValueChange={(details) => setState('place', details.value)}>
              <Menu.ItemGroupLabel>Position</Menu.ItemGroupLabel>
              <For each={PLACES}>
                {(place) => (
                  <Menu.RadioItem value={place.value}>
                    <place.icon class="color-faint" strokeWidth={1.75} aria-hidden="true" />
                    <Menu.ItemText>{place.label}</Menu.ItemText>
                    <Menu.ItemIndicator>
                      <Check strokeWidth={1.75} role="img" aria-label="Checked" />
                    </Menu.ItemIndicator>
                  </Menu.RadioItem>
                )}
              </For>
            </Menu.RadioItemGroup>
            <Menu.Separator />
            <Menu.CheckboxItem
              value="grid"
              checked={state.grid}
              onCheckedChange={(checked) => setState('grid', checked)}
            >
              <Menu.ItemText>Show grid</Menu.ItemText>
              <Menu.ItemIndicator>
                <Check strokeWidth={1.75} role="img" aria-label="Checked" />
              </Menu.ItemIndicator>
            </Menu.CheckboxItem>
            <Menu.CheckboxItem
              value="snap"
              checked={state.snap}
              onCheckedChange={(checked) => setState('snap', checked)}
            >
              <Menu.ItemText>Snap to edges</Menu.ItemText>
              <Menu.ItemIndicator>
                <Check strokeWidth={1.75} role="img" aria-label="Checked" />
              </Menu.ItemIndicator>
            </Menu.CheckboxItem>
          </Menu.Content>
        </Menu.Positioner>
      </Menu.Root>
    )
  },
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const check = (role: 'menuitemradio' | 'menuitemcheckbox', name: RegExp) =>
      within(c.getByRole(role, {name})).getByLabelText('Checked')
    await userEvent.click(c.getByText('Layout'))
    await waitFor(() => expect(check('menuitemradio', /^Floating/)).toBeVisible())
    await expect(check('menuitemradio', /^Top/)).not.toBeVisible()
    await expect(check('menuitemradio', /^Bottom/)).not.toBeVisible()
    await expect(check('menuitemcheckbox', /^Show grid/)).toBeVisible()
    await expect(check('menuitemcheckbox', /^Snap to edges/)).not.toBeVisible()
    await userEvent.click(c.getByRole('menuitemradio', {name: /^Top/}))
    await userEvent.click(c.getByText('Layout'))
    await waitFor(() => expect(check('menuitemradio', /^Top/)).toBeVisible())
    await expect(check('menuitemradio', /^Floating/)).not.toBeVisible()
  },
}

const LONG_ITEMS = Array.from({length: 40}, (_, index) => `Item ${index + 1}`)

export const LongMenu: Story = {
  render: () => (
    <div class="bottom-2 left-2 fixed">
      <Menu.Root>
        <Menu.Trigger class="color-base underline cursor-pointer">Many</Menu.Trigger>
        <Menu.Positioner>
          <Menu.Content>
            <For each={LONG_ITEMS}>{(item) => <Menu.Item value={item}>{item}</Menu.Item>}</For>
          </Menu.Content>
        </Menu.Positioner>
      </Menu.Root>
    </div>
  ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const trigger = c.getByRole('button', {name: 'Many'})
    await userEvent.click(trigger)
    await waitFor(() => expect(c.getByText('Item 1')).toBeVisible())
    await waitFor(() => {
      const content = c.getByRole('menu').getBoundingClientRect()
      expect(content.top).toBeGreaterThanOrEqual(0)
      expect(content.bottom).toBeLessThanOrEqual(window.innerHeight)
      expect(content.bottom).toBeLessThanOrEqual(trigger.getBoundingClientRect().top)
    })
    await userEvent.keyboard('{End}')
    await waitFor(() => {
      const last = c.getByText('Item 40')
      expect(last).toBeVisible()
      const box = last.getBoundingClientRect()
      const menu = c.getByRole('menu').getBoundingClientRect()
      expect(box.top).toBeGreaterThanOrEqual(menu.top)
      expect(box.bottom).toBeLessThanOrEqual(menu.bottom)
    })
    await userEvent.click(c.getByText('Item 40'))
    await waitFor(() => expect(c.queryByRole('menu')).not.toBeInTheDocument())
  },
}
