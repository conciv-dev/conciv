import {For} from 'solid-js'
import {Combobox} from './combobox.js'
import {useFilter} from '@ark-ui/solid/locale'
import {useListCollection} from '@ark-ui/solid/combobox'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, userEvent, waitFor, within} from 'storybook/test'

const meta: Meta<typeof Combobox.Root> = {title: 'ui-kit-system/Combobox', component: Combobox.Root}
export default meta
type Story = StoryObj<typeof Combobox.Root>

const CONTENT =
  'p-1 border border-strong rounded-lg bg-base flex flex-col w-3xs shadow-lg z-dropdown [outline:none] data-[state=open]:anim-combo'
const ITEM = 'flex items-center gap-2 py-1.5 px-2 rounded-md color-base cursor-pointer data-[highlighted]:bg-active'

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
    <Combobox.Root openOnClick collection={collection()} onInputValueChange={(d) => filter(d.inputValue)} class="w-3xs">
      <Combobox.Control class="relative">
        <Combobox.Input
          class="color-base font-sans px-3 border border-control rounded-lg bg-hover h-8 w-full [outline:none]"
          placeholder="Pick a model"
        />
      </Combobox.Control>
      <Combobox.Positioner>
        <Combobox.Content class={CONTENT}>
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
    const page = within(canvasElement.ownerDocument.body)
    const input = c.getByPlaceholderText('Pick a model')
    await expect(input).toBeVisible()
    await userEvent.click(input)
    await waitFor(() => expect(page.getByRole('option', {name: 'Claude Sonnet'})).toBeVisible())
  },
}
