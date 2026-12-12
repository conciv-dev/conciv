import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import {Popover} from './popover.js'
import {STORY_TEXT_TRIGGER} from './story.fixtures.js'

const meta: Meta = {title: 'ui-kit-system/Popover'}
export default meta
type Story = StoryObj

export const Default: Story = {
  render: () => (
    <Popover.Root>
      <Popover.Trigger class={STORY_TEXT_TRIGGER}>Open assistant</Popover.Trigger>
      <Popover.Positioner>
        <Popover.Content class="p-4 w-60">
          <Popover.Title class="text-sm color-base font-sans">Assistant</Popover.Title>
          <Popover.Description class="mt-1 text-xs color-muted">
            Ask anything about the running app.
          </Popover.Description>
        </Popover.Content>
      </Popover.Positioner>
    </Popover.Root>
  ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByText('Open assistant'))
    await waitFor(() => expect(c.getByText(/Ask anything/)).toBeVisible())
  },
}
