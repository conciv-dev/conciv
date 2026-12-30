import {createSignal} from 'solid-js'
import {ActionBarMore} from './action-bar-more.js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, userEvent, waitFor, within} from 'storybook/test'

const meta: Meta = {title: 'ui-kit-chat/primitives/ActionBarMore'}
export default meta
type Story = StoryObj

export const OverflowMenu: Story = {
  render: () => {
    const [picked, setPicked] = createSignal('')
    return (
      <div>
        <ActionBarMore.Root>
          <ActionBarMore.Trigger class="color-base px-2 py-1 border border-base rounded-md">⋯</ActionBarMore.Trigger>
          <ActionBarMore.Content>
            <ActionBarMore.Item value="copy" onSelect={() => setPicked('copy')}>
              Copy message
            </ActionBarMore.Item>
            <ActionBarMore.Separator />
            <ActionBarMore.Item value="export" onSelect={() => setPicked('export')}>
              Export markdown
            </ActionBarMore.Item>
          </ActionBarMore.Content>
        </ActionBarMore.Root>
        <div>Picked: {picked()}</div>
      </div>
    )
  },
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.click(c.getByText('⋯'))
    await waitFor(() => expect(page.getByRole('menuitem', {name: 'Export markdown'})).toBeVisible())
    await userEvent.click(page.getByRole('menuitem', {name: 'Export markdown'}))
    await waitFor(() => expect(c.getByText(/Picked: export/)).toBeVisible())
  },
}
