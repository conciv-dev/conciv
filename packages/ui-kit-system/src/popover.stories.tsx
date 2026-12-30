import {Popover} from './popover.js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, userEvent, waitFor, within} from 'storybook/test'

const meta: Meta = {title: 'ui-kit-system/Popover'}
export default meta
type Story = StoryObj

export const Default: Story = {
  render: () => (
    <Popover.Root>
      <Popover.Trigger class="color-base underline cursor-pointer">Open assistant</Popover.Trigger>
      <Popover.Positioner>
        <Popover.Content class="p-4 w-56" aria-label="Assistant">
          <Popover.Title class="text-[0.8125rem] color-base font-sans">Assistant</Popover.Title>
          <Popover.Description class="mt-1 text-[0.75rem] color-muted">
            Ask anything about the running app.
          </Popover.Description>
        </Popover.Content>
      </Popover.Positioner>
    </Popover.Root>
  ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.click(c.getByText('Open assistant'))
    const surface = await page.findByRole('dialog', {name: 'Assistant'})
    await waitFor(() => expect(within(surface).getByText(/Ask anything/)).toBeVisible())
  },
}
