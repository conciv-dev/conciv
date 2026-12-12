import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {For} from 'solid-js'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import {useFilter} from '@ark-ui/solid/locale'
import {useListCollection} from '@ark-ui/solid/combobox'
import {Combobox} from './combobox.js'
import {LIST_OPTION, LIST_OPTIONS} from './popup-classes.js'

const meta: Meta<typeof Combobox.Root> = {title: 'ui-kit-system/Combobox', component: Combobox.Root}
export default meta
type Story = StoryObj<typeof Combobox.Root>

const ITEM = `${LIST_OPTION} color-base`

function Demo() {
  const filterFn = useFilter({sensitivity: 'base'})
  const {collection, filter} = useListCollection({
    initialItems: [
      {label: 'Claude Opus', value: 'opus'},
      {label: 'Claude Sonnet', value: 'sonnet'},
      {label: 'Claude Haiku', value: 'haiku'},
    ],
    filter: filterFn().contains,
  })
  return (
    <Combobox.Root openOnClick collection={collection()} onInputValueChange={(d) => filter(d.inputValue)} class="w-64">
      <Combobox.Control class="relative">
        <Combobox.Input
          class="color-base font-sans px-3 outline-none border border-control rounded-lg bg-hover h-8 w-full"
          placeholder="Pick a model"
        />
      </Combobox.Control>
      <Combobox.Positioner>
        <Combobox.Content class={LIST_OPTIONS}>
          <For each={collection().items}>
            {(item) => (
              <Combobox.Item item={item} class={ITEM}>
                <Combobox.ItemText>{item.label}</Combobox.ItemText>
              </Combobox.Item>
            )}
          </For>
        </Combobox.Content>
      </Combobox.Positioner>
    </Combobox.Root>
  )
}

export const Default: Story = {
  render: () => <Demo />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const input = c.getByPlaceholderText('Pick a model')
    await expect(input).toBeVisible()
    await userEvent.click(input)
    await waitFor(() => expect(c.getByText('Claude Sonnet')).toBeVisible())
  },
}
